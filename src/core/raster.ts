// The engine without a GPU: the same effects, masks and compositing as ../browser, on plain
// pixel buffers. Each filter follows the WebGL shader it stands in for, in premultiplied
// 8-bit, so the two stay visually alike. Differences are listed in docs/node-engine.md.
import type { EffectSettings } from "./effect-catalog";
import {
  gaussianRadius,
  motionKernelSize,
  motionVelocity,
  pixelateBlockSize,
} from "./effect-params";
import type { Mask, Operation, Point, Stroke } from "./history";
import type { ImageSize } from "./image-size";
import { PINCEL_SOFTNESS, pincelDabs } from "./pincel";
import { alphaAt, clampSoftness, dabPositions } from "./soft-stroke";

// RGBA, 4 bytes per pixel, row by row, alpha not premultiplied (the layout of ImageData).
export interface RasterImage extends ImageSize {
  data: Uint8ClampedArray;
}

// A rectangle in image pixels; every pixel it touches is covered.
export interface Region extends Point {
  width: number;
  height: number;
}

export type RasterOperation =
  Operation | { kind: "effect"; settings: EffectSettings; mask: Mask | Region };

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

// BlurFilter's 5-sample kernel and pass count, as src/browser/effects.ts configures it.
const GAUSSIAN_KERNEL = [
  0.153388, 0.221461, 0.250301, 0.221461, 0.153388,
] as const;
const GAUSSIAN_PASSES = 4;

export function renderOperations(
  image: RasterImage,
  operations: readonly RasterOperation[],
): RasterImage {
  const { width, height } = image;
  if (image.data.length !== width * height * 4)
    throw new RangeError("Pixel data does not match the image size");
  const original = premultiply(image);
  let result = original;
  for (const operation of operations) {
    const box = maskBox(operation.mask, image);
    if (!box) continue;
    const top =
      operation.kind === "effect"
        ? applyEffect(result, operation.settings, box)
        : crop(original, box);
    result = composite(result, top, box, operation.mask);
  }
  return { width, height, data: unpremultiply(result) };
}

function premultiply(image: RasterImage): Pixels {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 0;
    if (alpha === 255) continue;
    for (let c = 0; c < 3; c++)
      data[i + c] = ((data[i + c] ?? 0) * alpha) / 255;
  }
  return { width: image.width, height: image.height, data };
}

function unpremultiply(pixels: Pixels): Uint8ClampedArray {
  const data = new Uint8ClampedArray(pixels.data);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 0;
    if (alpha === 255 || alpha === 0) continue;
    for (let c = 0; c < 3; c++)
      data[i + c] = ((data[i + c] ?? 0) * 255) / alpha;
  }
  return data;
}

function crop(source: Pixels, box: Box): Pixels {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const start = ((box.top + y) * source.width + box.left) * 4;
    data.set(source.data.subarray(start, start + width * 4), y * width * 4);
  }
  return { width, height, data };
}

// The image pixels an operation can change, or null when the mask misses the image.
function maskBox(mask: RasterOperation["mask"], size: ImageSize): Box | null {
  let left = 0;
  let top = 0;
  let right = size.width;
  let bottom = size.height;
  if (mask !== "whole") {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    if (isRegion(mask)) {
      if (!(mask.width > 0 && mask.height > 0)) return null;
      minX = mask.x;
      minY = mask.y;
      maxX = mask.x + mask.width;
      maxY = mask.y + mask.height;
    } else {
      for (const stroke of mask) {
        const radius = stroke.diameter / 2;
        for (const point of stroke.points) {
          minX = Math.min(minX, point.x - radius);
          minY = Math.min(minY, point.y - radius);
          maxX = Math.max(maxX, point.x + radius);
          maxY = Math.max(maxY, point.y + radius);
        }
      }
    }
    left = Math.max(left, Math.floor(minX));
    top = Math.max(top, Math.floor(minY));
    right = Math.min(right, Math.ceil(maxX));
    bottom = Math.min(bottom, Math.ceil(maxY));
  }
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

function isRegion(mask: Mask | Region): mask is Region {
  return mask !== "whole" && !Array.isArray(mask);
}

function composite(
  base: Pixels,
  top: Pixels,
  box: Box,
  mask: RasterOperation["mask"],
): Pixels {
  const data = new Uint8ClampedArray(base.data);
  const coverage =
    mask === "whole" || isRegion(mask) ? null : strokeCoverage(mask, box);
  for (let y = 0; y < top.height; y++) {
    for (let x = 0; x < top.width; x++) {
      const amount = coverage ? (coverage[y * top.width + x] ?? 0) : 1;
      if (amount === 0) continue;
      const from = (y * top.width + x) * 4;
      const to = ((box.top + y) * base.width + box.left + x) * 4;
      // A whole-image operation replaces the pixel; a masked one is drawn over it.
      const keep =
        mask === "whole" ? 0 : 1 - ((top.data[from + 3] ?? 0) / 255) * amount;
      for (let c = 0; c < 4; c++) {
        data[to + c] =
          (top.data[from + c] ?? 0) * amount + (data[to + c] ?? 0) * keep;
      }
    }
  }
  return { width: base.width, height: base.height, data };
}

function strokeCoverage(strokes: readonly Stroke[], box: Box): Float32Array {
  const width = box.right - box.left;
  const coverage = new Float32Array(width * (box.bottom - box.top));

  // Source-over of one dab's alpha on every pixel centre within its radius.
  function stamp(
    center: Point,
    diameter: number,
    alpha: (radiusFraction: number) => number,
  ): void {
    const radius = diameter / 2;
    const endY = Math.min(box.bottom, Math.ceil(center.y + radius));
    const endX = Math.min(box.right, Math.ceil(center.x + radius));
    for (
      let y = Math.max(box.top, Math.floor(center.y - radius));
      y < endY;
      y++
    ) {
      for (
        let x = Math.max(box.left, Math.floor(center.x - radius));
        x < endX;
        x++
      ) {
        const distance = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y);
        if (distance > radius) continue;
        const i = (y - box.top) * width + x - box.left;
        const under = coverage[i] ?? 0;
        coverage[i] = under + alpha(distance / radius) * (1 - under);
      }
    }
  }

  // As in the browser renderer, one Pincel stroke makes the whole mask a Pincel mask.
  if (strokes.some((stroke) => stroke.pincel)) {
    for (const { points, strength, diameter } of strokes) {
      for (const dab of pincelDabs(points, strength ?? [], diameter))
        stamp(dab, diameter, (r) => dab.alpha * alphaAt(PINCEL_SOFTNESS, r));
    }
    return coverage;
  }

  for (const { points, diameter, softness } of strokes) {
    const soft = clampSoftness(softness ?? 0);
    if (soft > 0) {
      for (const point of dabPositions(points, 0, diameter))
        stamp(point, diameter, (r) => alphaAt(soft, r));
      continue;
    }
    // A hard stroke is every pixel within a radius of the path: round caps and joins.
    const radius = diameter / 2;
    const segments = Math.max(1, points.length - 1);
    for (let s = 0; s < segments; s++) {
      const a = points[s];
      const b = points[s + 1] ?? a;
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const endY = Math.min(box.bottom, Math.ceil(Math.max(a.y, b.y) + radius));
      const endX = Math.min(box.right, Math.ceil(Math.max(a.x, b.x) + radius));
      for (
        let y = Math.max(box.top, Math.floor(Math.min(a.y, b.y) - radius));
        y < endY;
        y++
      ) {
        for (
          let x = Math.max(box.left, Math.floor(Math.min(a.x, b.x) - radius));
          x < endX;
          x++
        ) {
          const px = x + 0.5 - a.x;
          const py = y + 0.5 - a.y;
          const t = lengthSquared
            ? Math.min(1, Math.max(0, (px * dx + py * dy) / lengthSquared))
            : 0;
          if (Math.hypot(px - t * dx, py - t * dy) <= radius)
            coverage[(y - box.top) * width + x - box.left] = 1;
        }
      }
    }
  }
  return coverage;
}

// The effect over `box`, sampling the whole image and repeating its edge pixels.
function applyEffect(
  source: Pixels,
  settings: EffectSettings,
  box: Box,
): Pixels {
  switch (settings.effect) {
    case "gaussian":
      return gaussian(source, gaussianRadius(settings, source), box);
    case "pixelate":
      return pixelate(source, pixelateBlockSize(settings, source), box);
    case "motion":
      return motion(source, motionVelocity(settings, source), box);
  }
}

// Four passes per axis, each at half the step of the one before, like PixiJS BlurFilter.
function gaussian(source: Pixels, strength: number, box: Box): Pixels {
  let squares = 0;
  for (let i = 0; i < GAUSSIAN_PASSES; i++) squares += 0.25 ** i;
  const first = strength / Math.sqrt(squares);
  // How far the passes can reach, so a window this much larger than the box is enough.
  const margin = Math.ceil(first * 4) + GAUSSIAN_PASSES * 2;
  const window = {
    left: Math.max(0, box.left - margin),
    top: Math.max(0, box.top - margin),
    right: Math.min(source.width, box.right + margin),
    bottom: Math.min(source.height, box.bottom + margin),
  };
  let pixels = crop(source, window);
  for (const horizontal of [true, false]) {
    for (let i = 0; i < GAUSSIAN_PASSES; i++)
      pixels = gaussianPass(pixels, first * 0.5 ** i, horizontal);
  }
  return crop(pixels, {
    left: box.left - window.left,
    top: box.top - window.top,
    right: box.right - window.left,
    bottom: box.bottom - window.top,
  });
}

function gaussianPass(
  source: Pixels,
  step: number,
  horizontal: boolean,
): Pixels {
  const { width, height, data } = source;
  const out = new Uint8ClampedArray(data.length);
  const length = horizontal ? width : height;
  const lines = horizontal ? height : width;
  const along = horizontal ? 4 : width * 4;
  const across = horizontal ? width * 4 : 4;
  const taps = GAUSSIAN_KERNEL.map((weight, i) => {
    const offset = (i - 2) * step;
    const whole = Math.floor(offset);
    const part = offset - whole;
    return { whole, near: weight * (1 - part), far: weight * part };
  });
  const sum = [0, 0, 0, 0];
  const last = length - 1;
  for (let line = 0; line < lines; line++) {
    const start = line * across;
    for (let p = 0; p < length; p++) {
      sum.fill(0);
      for (const { whole, near, far } of taps) {
        const a = start + Math.min(last, Math.max(0, p + whole)) * along;
        const b = start + Math.min(last, Math.max(0, p + whole + 1)) * along;
        for (let c = 0; c < 4; c++)
          sum[c] =
            (sum[c] ?? 0) +
            (data[a + c] ?? 0) * near +
            (data[b + c] ?? 0) * far;
      }
      for (let c = 0; c < 4; c++) out[start + p * along + c] = sum[c] ?? 0;
    }
  }
  return { width, height, data: out };
}

// Each block takes the linear sample at its top-left corner, as the pixi-filters shader does:
// the mean of the four pixels meeting there, not of the whole block.
function pixelate(source: Pixels, block: number, box: Box): Pixels {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const cornerY = Math.floor((box.top + y + 0.5) / block) * block;
    const y0 = Math.max(0, cornerY - 1) * source.width;
    const y1 = Math.min(source.height - 1, cornerY) * source.width;
    for (let x = 0; x < width; x++) {
      const cornerX = Math.floor((box.left + x + 0.5) / block) * block;
      const x0 = Math.max(0, cornerX - 1);
      const x1 = Math.min(source.width - 1, cornerX);
      for (let c = 0; c < 4; c++) {
        data[(y * width + x) * 4 + c] =
          ((source.data[(y0 + x0) * 4 + c] ?? 0) +
            (source.data[(y0 + x1) * 4 + c] ?? 0) +
            (source.data[(y1 + x0) * 4 + c] ?? 0) +
            (source.data[(y1 + x1) * 4 + c] ?? 0)) /
          4;
      }
    }
  }
  return { width, height, data };
}

// The mean of the pixel and `kernel - 1` linear samples along the velocity, centred on it.
function motion(source: Pixels, velocity: Point, box: Box): Pixels {
  const kernel = motionKernelSize(Math.hypot(velocity.x, velocity.y));
  const taps = Array.from({ length: kernel - 1 }, (_, i) => {
    const t = i / (kernel - 1) - 0.5;
    const dx = velocity.x * t;
    const dy = velocity.y * t;
    const x = Math.floor(dx);
    const y = Math.floor(dy);
    return { x, y, fx: dx - x, fy: dy - y };
  });
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const data = new Uint8ClampedArray(width * height * 4);
  const lastX = source.width - 1;
  const lastY = source.height - 1;
  const sum = [0, 0, 0, 0];
  for (let row = 0; row < height; row++) {
    const y = box.top + row;
    for (let column = 0; column < width; column++) {
      const x = box.left + column;
      const center = (y * source.width + x) * 4;
      for (let c = 0; c < 4; c++) sum[c] = source.data[center + c] ?? 0;
      for (const tap of taps) {
        const x0 = Math.min(lastX, Math.max(0, x + tap.x));
        const x1 = Math.min(lastX, Math.max(0, x + tap.x + 1));
        const y0 = Math.min(lastY, Math.max(0, y + tap.y)) * source.width;
        const y1 = Math.min(lastY, Math.max(0, y + tap.y + 1)) * source.width;
        for (let c = 0; c < 4; c++) {
          const above =
            (source.data[(y0 + x0) * 4 + c] ?? 0) * (1 - tap.fx) +
            (source.data[(y0 + x1) * 4 + c] ?? 0) * tap.fx;
          const below =
            (source.data[(y1 + x0) * 4 + c] ?? 0) * (1 - tap.fx) +
            (source.data[(y1 + x1) * 4 + c] ?? 0) * tap.fx;
          sum[c] = (sum[c] ?? 0) + above * (1 - tap.fy) + below * tap.fy;
        }
      }
      for (let c = 0; c < 4; c++)
        data[(row * width + column) * 4 + c] = (sum[c] ?? 0) / kernel;
    }
  }
  return { width, height, data };
}
