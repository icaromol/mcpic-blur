// Must load before any PixiJS renderer is created: replaces the shader code PixiJS would
// otherwise build with new Function, which the page CSP (no 'unsafe-eval') blocks.
import "pixi.js/unsafe-eval";
import {
  Application,
  Container,
  type Filter,
  Graphics,
  RenderTexture,
  Sprite,
  Texture,
  type WebGLRenderer,
} from "pixi.js";
import type { Operation, Stroke } from "../core/history";
import type { ImageSize } from "../core/image-size";
import {
  PINCEL_SOFTNESS,
  type PincelDab,
  pincelDabs,
  pincelDabsSplit,
  pincelLength,
  pincelStableLength,
} from "../core/pincel";
import {
  clampSoftness,
  dabPositions,
  gradientProfile,
} from "../core/soft-stroke";
import { effectFilters } from "./effects";

interface Targets {
  // Input of the operation being edited.
  base: RenderTexture;
  // Base with the operation's effect applied (unused for restore, which reads the original).
  source: RenderTexture;
  // White where the operation applies.
  mask: RenderTexture;
  // What is on screen and what gets exported.
  result: RenderTexture;
}

const MASK_COLOR = 0xffffff;
const DAB_TEXTURE_SIZE = 256;

// Renders an operation list. Each operation blurs the current result and composites it back
// through its mask. The last operation's base, source and mask stay cached, so a brush stroke
// that extends it only draws into the mask and composites again.
export class Renderer {
  private original: Texture | null = null;
  private image: ImageBitmap | null = null;
  private targets: Targets | null = null;
  private readonly display = new Sprite();
  private operations: readonly Operation[] = [];
  private rendered: readonly Operation[] = [];
  private drawnPoints = new WeakMap<Stroke, number>();
  private readonly dabTextures = new Map<number, Texture>();
  // Settled part of the current Pincel mask, kept across frames so only the moving end taper
  // is restamped. Null until a Pincel stroke grows past its stable length.
  private pincelBody: RenderTexture | null = null;
  private pincelActiveStroke: Stroke | null = null;
  private pincelStableCount = 0;

  private constructor(private readonly app: Application<WebGLRenderer>) {
    app.stage.addChild(this.display);
    // PixiJS reuploads the original on restore but not the render targets, which come back
    // empty, so everything is drawn again from the last operation list asked for.
    app.canvas.addEventListener("webglcontextrestored", () => {
      if (!this.targets || !this.original) return;
      this.renderAll(this.operations);
      this.show(this.operations, this.targets);
    });
  }

  static async create(): Promise<Renderer> {
    const app = new Application<WebGLRenderer>();
    await app.init({
      // An array, not a string: a string lets PixiJS fall back to a Canvas2D renderer that
      // skips every filter, so the app would export the image unblurred.
      preference: ["webgl"],
      autoStart: false,
      backgroundAlpha: 0,
      width: 1,
      height: 1,
    });
    return new Renderer(app);
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  get maxTextureSize(): number {
    const { gl } = this.app.renderer;
    return gl.getParameter(gl.MAX_TEXTURE_SIZE);
  }

  get contextLost(): boolean {
    return this.app.renderer.gl.isContextLost();
  }

  get size(): ImageSize | null {
    return this.image && { width: this.image.width, height: this.image.height };
  }

  // Takes ownership of the bitmap and closes it when replaced.
  setImage(image: ImageBitmap): void {
    this.releaseImage();
    const { width, height } = image;
    this.image = image;
    this.original = Texture.from(image);
    const create = () => RenderTexture.create({ width, height });
    this.targets = {
      base: create(),
      source: create(),
      mask: create(),
      result: create(),
    };
    this.app.renderer.resize(width, height);
    this.render([]);
  }

  render(operations: readonly Operation[]): void {
    this.operations = operations;
    if (!this.targets || !this.original || this.contextLost) return;
    const previous = this.rendered;
    const last = operations.at(-1);

    if (
      last &&
      operations.length === previous.length &&
      sameOperations(operations, previous, operations.length - 1)
    ) {
      const before = previous.at(-1);
      if (before && extendsOperation(last, before)) {
        this.drawMask(last);
        this.composite(last);
      } else {
        this.renderAll(operations);
      }
    } else if (
      last &&
      operations.length === previous.length + 1 &&
      sameOperations(operations, previous, previous.length)
    ) {
      this.apply(last);
    } else {
      this.renderAll(operations);
    }

    this.show(operations, this.targets);
  }

  private show(operations: readonly Operation[], targets: Targets): void {
    this.rendered = operations;
    this.display.texture = targets.result;
    this.app.render();
  }

  // Full-resolution copy of the current result, independent of how the canvas is displayed.
  toCanvas(): HTMLCanvasElement {
    if (!this.targets) throw new Error("No image loaded");
    return this.app.renderer.extract.canvas(
      this.targets.result,
    ) as HTMLCanvasElement;
  }

  destroy(): void {
    this.releaseImage();
    this.app.destroy(true, { children: true });
  }

  private renderAll(operations: readonly Operation[]): void {
    if (!this.targets || !this.original) return;
    this.drawnPoints = new WeakMap();
    this.resetPincelMask();
    this.draw(new Sprite(this.original), this.targets.result);
    for (const operation of operations) this.apply(operation);
  }

  private apply(operation: Operation): void {
    if (!this.targets || !this.original) return;
    const targets = this.targets;
    // The previous result becomes this operation's base; the old base is free to overwrite.
    [targets.base, targets.result] = [targets.result, targets.base];

    if (operation.kind === "effect") {
      const filter = effectFilters[operation.settings.effect](
        operation.settings,
        targets.base,
      );
      this.draw(new Sprite(targets.base), targets.source, [filter]);
      filter.destroy();
    }
    if (operation.mask !== "whole") {
      if (operation.mask.some((stroke) => stroke.pincel))
        this.resetPincelMask();
      this.app.renderer.render({
        container: new Container(),
        target: targets.mask,
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
      this.drawMask(operation);
    }
    this.composite(operation);
  }

  private composite(operation: Operation): void {
    if (!this.targets || !this.original) return;
    const { base, source, mask, result } = this.targets;
    const top = new Sprite(
      operation.kind === "restore" ? this.original : source,
    );
    if (operation.mask === "whole") {
      this.draw(top, result);
      return;
    }
    const scene = new Container();
    const maskSprite = new Sprite(mask);
    top.setMask({ mask: maskSprite, channel: "alpha" });
    scene.addChild(new Sprite(base), top, maskSprite);
    this.draw(scene, result);
  }

  private drawMask(operation: Operation): void {
    if (!this.targets || operation.mask === "whole") return;
    // Strokes only merge into one mask when they share the Pincel flag, so a mask is all
    // Pincel or none.
    if (operation.mask.some((stroke) => stroke.pincel)) {
      this.drawPincelMask(operation.mask);
      return;
    }
    const container = new Container();
    const graphics = new Graphics();
    let hasGraphics = false;
    for (const stroke of operation.mask) {
      const drawn = this.drawnPoints.get(stroke) ?? 0;
      if (drawn >= stroke.points.length) continue;
      const softness = clampSoftness(stroke.softness ?? 0);
      if (softness > 0) {
        this.stampSoftStroke(container, stroke, drawn, softness);
      } else {
        drawStroke(graphics, stroke, drawn);
        hasGraphics = true;
      }
      this.drawnPoints.set(stroke, stroke.points.length);
    }
    if (hasGraphics) container.addChild(graphics);
    this.app.renderer.render({
      container,
      target: this.targets.mask,
      clear: false,
      clearColor: [0, 0, 0, 0],
    });
    container.destroy({ children: true });
  }

  // A Pincel stroke's end taper depends on where the stroke ends, so the whole stroke used to
  // be restamped on every extension: O(n²) in the number of points. The settled dabs are kept
  // in a body texture and only the moving tail is restamped, so each frame costs O(1) sprites
  // while the exported pixels stay identical.
  private drawPincelMask(strokes: readonly Stroke[]): void {
    const targets = this.targets;
    if (!targets) return;
    const last = strokes[strokes.length - 1];
    if (!last) return;
    if (pincelLength(last.points) < pincelStableLength(last.diameter)) {
      this.resetPincelMask();
      const container = new Container();
      for (const stroke of strokes)
        this.stampPincelDabs(
          container,
          pincelDabs(stroke.points, stroke.strength ?? [], stroke.diameter),
          stroke.diameter,
        );
      this.renderMask(container);
      return;
    }
    if (!this.pincelBody) {
      this.pincelBody = RenderTexture.create({
        width: targets.mask.width,
        height: targets.mask.height,
      });
      this.pincelActiveStroke = null;
    }
    if (this.pincelActiveStroke !== last) {
      if (this.pincelActiveStroke) {
        const previous = this.pincelActiveStroke;
        this.stampPincelDabsIntoBody(
          pincelDabsSplit(
            previous.points,
            previous.strength ?? [],
            previous.diameter,
          ).tail,
          previous.diameter,
        );
      } else {
        this.clearPincelBody();
        for (let i = 0; i < strokes.length - 1; i++) {
          const stroke = strokes[i];
          if (stroke)
            this.stampPincelDabsIntoBody(
              pincelDabs(stroke.points, stroke.strength ?? [], stroke.diameter),
              stroke.diameter,
            );
        }
      }
      this.pincelActiveStroke = last;
      this.pincelStableCount = 0;
    }
    const { stable, tail } = pincelDabsSplit(
      last.points,
      last.strength ?? [],
      last.diameter,
    );
    if (stable.length > this.pincelStableCount) {
      this.stampPincelDabsIntoBody(
        stable.slice(this.pincelStableCount),
        last.diameter,
      );
      this.pincelStableCount = stable.length;
    }
    const container = new Container();
    container.addChild(new Sprite(this.pincelBody));
    this.stampPincelDabs(container, tail, last.diameter);
    this.renderMask(container);
  }

  private stampPincelDabs(
    container: Container,
    dabs: readonly PincelDab[],
    diameter: number,
  ): void {
    const texture = this.dabTexture(PINCEL_SOFTNESS);
    for (const dab of dabs) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.width = diameter;
      sprite.height = diameter;
      sprite.position.set(dab.x, dab.y);
      sprite.alpha = dab.alpha;
      container.addChild(sprite);
    }
  }

  private stampPincelDabsIntoBody(
    dabs: readonly PincelDab[],
    diameter: number,
  ): void {
    if (!this.pincelBody || dabs.length === 0) return;
    const container = new Container();
    this.stampPincelDabs(container, dabs, diameter);
    this.app.renderer.render({
      container,
      target: this.pincelBody,
      clear: false,
      clearColor: [0, 0, 0, 0],
    });
    container.destroy({ children: true });
  }

  private renderMask(container: Container): void {
    if (!this.targets) {
      container.destroy({ children: true });
      return;
    }
    this.app.renderer.render({
      container,
      target: this.targets.mask,
      clear: true,
      clearColor: [0, 0, 0, 0],
    });
    container.destroy({ children: true });
  }

  private resetPincelMask(): void {
    this.pincelActiveStroke = null;
    this.pincelStableCount = 0;
    this.clearPincelBody();
  }

  private clearPincelBody(): void {
    if (!this.pincelBody) return;
    const empty = new Container();
    this.app.renderer.render({
      container: empty,
      target: this.pincelBody,
      clear: true,
      clearColor: [0, 0, 0, 0],
    });
    empty.destroy();
  }

  private stampSoftStroke(
    container: Container,
    stroke: Stroke,
    from: number,
    softness: number,
  ): void {
    const texture = this.dabTexture(softness);
    for (const point of dabPositions(stroke.points, from, stroke.diameter)) {
      const dab = new Sprite(texture);
      dab.anchor.set(0.5);
      dab.width = stroke.diameter;
      dab.height = stroke.diameter;
      dab.position.set(point.x, point.y);
      container.addChild(dab);
    }
  }

  private dabTexture(softness: number): Texture {
    const cached = this.dabTextures.get(softness);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = DAB_TEXTURE_SIZE;
    canvas.height = DAB_TEXTURE_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D context for the soft brush");
    const radius = DAB_TEXTURE_SIZE / 2;
    const gradient = context.createRadialGradient(
      radius,
      radius,
      0,
      radius,
      radius,
      radius,
    );
    for (const stop of gradientProfile(softness)) {
      gradient.addColorStop(stop.offset, `rgba(255, 255, 255, ${stop.alpha})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, DAB_TEXTURE_SIZE, DAB_TEXTURE_SIZE);
    const texture = Texture.from(canvas);
    this.dabTextures.set(softness, texture);
    return texture;
  }

  private draw(
    container: Container,
    target: RenderTexture,
    filters?: Filter[],
  ): void {
    if (filters) container.filters = filters;
    this.app.renderer.render({
      container,
      target,
      clear: true,
      clearColor: [0, 0, 0, 0],
    });
    container.destroy({ children: true });
  }

  private releaseImage(): void {
    if (this.targets)
      for (const texture of Object.values(this.targets)) texture.destroy(true);
    this.pincelBody?.destroy(true);
    this.pincelBody = null;
    this.pincelActiveStroke = null;
    this.pincelStableCount = 0;
    for (const texture of this.dabTextures.values()) texture.destroy(true);
    this.dabTextures.clear();
    this.targets = null;
    this.original?.destroy(true);
    this.original = null;
    this.image?.close();
    this.image = null;
    this.operations = [];
    this.rendered = [];
    this.display.texture = Texture.EMPTY;
  }
}

// Draws the points from `from` on, joined to the point before so segments connect.
function drawStroke(graphics: Graphics, stroke: Stroke, from: number): void {
  const [first, ...rest] = stroke.points.slice(Math.max(0, from - 1));
  if (!first) return;
  // A click without a drag paints one dab.
  if (stroke.points.length === 1) {
    graphics.circle(first.x, first.y, stroke.diameter / 2).fill(MASK_COLOR);
    return;
  }
  graphics.moveTo(first.x, first.y);
  for (const point of rest) graphics.lineTo(point.x, point.y);
  graphics.stroke({
    width: stroke.diameter,
    color: MASK_COLOR,
    cap: "round",
    join: "round",
  });
}

function sameOperations(
  a: readonly Operation[],
  b: readonly Operation[],
  count: number,
): boolean {
  for (let i = 0; i < count; i++) {
    const left = a[i];
    const right = b[i];
    if (!left || !right || !sameOperation(left, right)) return false;
  }
  return true;
}

function sameOperation(a: Operation, b: Operation): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "effect" && b.kind === "effect" && a.settings !== b.settings)
    return false;
  if (a.mask === "whole" || b.mask === "whole") return a.mask === b.mask;
  return (
    a.mask.length === b.mask.length &&
    a.mask.every((stroke, i) => stroke === b.mask[i])
  );
}

// True when `next` is `previous` with more strokes or more points; only the new parts need drawing.
function extendsOperation(next: Operation, previous: Operation): boolean {
  if (
    next.kind !== previous.kind ||
    next.mask === "whole" ||
    previous.mask === "whole"
  )
    return false;
  if (
    next.kind === "effect" &&
    previous.kind === "effect" &&
    next.settings !== previous.settings
  )
    return false;
  const before = previous.mask;
  return (
    next.mask.length >= before.length &&
    before.every((stroke, i) => stroke === next.mask[i])
  );
}
