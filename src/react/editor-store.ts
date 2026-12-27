import { loadRenderer, type Renderer } from "../browser/load-renderer";
import type { EffectSettings } from "../core/effect-catalog";
import {
  History,
  type Point,
  type Stroke,
  toOperations,
} from "../core/history";
import type { ImageSize } from "../core/image-size";
import { speedStrength } from "../core/pincel";
import { errorCode } from "../errors";
import { downloadBlob, exportFileName } from "../export/download";
import {
  type ExportFormat,
  encodeImage,
  exportFormats,
} from "../export/encode";
import { decodeImage } from "../input/decode";
import { fetchImage } from "../input/url";
import {
  atMaxZoom,
  atMinZoom,
  fitZoom,
  zoomIn as nextZoomIn,
  zoomOut as nextZoomOut,
  wheelZoom as wheelNextZoom,
  zoomPercent,
} from "../ui/zoom";

export type Tool = "blur" | "eraser";
export type Applicator = "solid" | "brush" | "spray";

export const MIN_BRUSH = 4;
const UNLOADED_MAX_BRUSH = 400;

export interface DownscaleNotice {
  original: ImageSize;
  scaled: ImageSize;
  max: number;
}

export interface EditorState {
  renderer: Renderer | null;
  settings: EffectSettings;
  tool: Tool;
  applicator: Applicator;
  wholeImageArmed: boolean;
  brushSize: number;
  maxBrush: number;
  softness: number;
  format: ExportFormat;
  fileName: string;
  hasImage: boolean;
  loading: boolean;
  error: string;
  notice: DownscaleNotice | null;
  imageSize: ImageSize;
  viewportSize: ImageSize;
  zoom: number;
  fitting: boolean;
  zoomPercent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export type EditorInputs = Partial<
  Pick<
    EditorState,
    | "tool"
    | "applicator"
    | "wholeImageArmed"
    | "brushSize"
    | "softness"
    | "format"
    | "error"
  >
>;

export interface EditorStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): EditorState;
  update(inputs: EditorInputs): void;
  updateSettings(settings: Partial<EffectSettings>): void;
  start(): Promise<Renderer | null>;
  stop(): void;
  open(blob: Blob, name: string): Promise<void>;
  openUrl(url: URL): Promise<void>;
  blurEntireImage(): void;
  beginStroke(point: Point, diameter: number, time?: number): void;
  extendStroke(point: Point, time?: number): void;
  endStroke(): void;
  undo(): void;
  redo(): void;
  resizeBrush(factor: number): void;
  setViewport(size: ImageSize): void;
  zoomIn(): void;
  zoomOut(): void;
  fitToScreen(): void;
  actualSize(): void;
  wheelZoom(deltaY: number): void;
  download(): Promise<void>;
}

function fileNameFromUrl(url: URL): string {
  return decodeURIComponent(url.pathname.split("/").pop() ?? "") || "image";
}

// The brush is in source-image pixels, so the widest stroke that still fits the screen
// is the visible width divided by the zoom. It never goes past the image width.
function brushLimit(image: ImageSize, viewport: ImageSize, zoom: number) {
  if (image.width <= 0) return UNLOADED_MAX_BRUSH;
  if (viewport.width <= 0 || zoom <= 0) return Math.max(MIN_BRUSH, image.width);
  return Math.max(
    MIN_BRUSH,
    Math.min(image.width, Math.round(viewport.width / zoom)),
  );
}

export function createEditorStore(proxyUrl: string): EditorStore {
  const history = new History();
  const listeners = new Set<() => void>();

  // Everything the views show that follows from the rest is worked out here, so a change
  // to the zoom, the viewport or the image always leaves the zoom and the brush consistent.
  function derive(next: EditorState): EditorState {
    const zoom = next.fitting
      ? fitZoom(next.imageSize, next.viewportSize)
      : next.zoom;
    const maxBrush = brushLimit(next.imageSize, next.viewportSize, zoom);
    return {
      ...next,
      zoom,
      maxBrush,
      brushSize: Math.min(next.brushSize, maxBrush),
      zoomPercent: zoomPercent(zoom),
      canZoomIn: !atMaxZoom(zoom),
      canZoomOut: !atMinZoom(zoom),
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    };
  }

  let state = derive({
    renderer: null,
    settings: { effect: "gaussian", intensity: 50, angle: 0 },
    tool: "blur",
    applicator: "solid",
    wholeImageArmed: false,
    brushSize: 40,
    maxBrush: UNLOADED_MAX_BRUSH,
    softness: 50,
    format: "png",
    fileName: "",
    hasImage: false,
    loading: false,
    error: "",
    notice: null,
    imageSize: { width: 0, height: 0 },
    viewportSize: { width: 0, height: 0 },
    zoom: 1,
    fitting: true,
    zoomPercent: 100,
    canZoomIn: true,
    canZoomOut: true,
    canUndo: false,
    canRedo: false,
  });

  function set(patch: Partial<EditorState>): void {
    state = derive({ ...state, ...patch });
    for (const listener of listeners) listener();
  }

  let activeStroke: Stroke | null = null;
  let lastSample: { point: Point; time: number } | null = null;
  let frame = 0;

  // The renderer chunk loads after first paint. An image opened before it arrives waits
  // for it instead of being dropped.
  let ready: Promise<Renderer | null> | null = null;

  function start(): Promise<Renderer | null> {
    ready ??= loadRenderer().then(
      (instance) => {
        instance.canvas.addEventListener("webglcontextlost", () => {
          set({ error: "webgl_context_lost" });
        });
        instance.canvas.addEventListener("webglcontextrestored", () => {
          if (state.error === "webgl_context_lost") set({ error: "" });
        });
        set({ renderer: instance });
        return instance;
      },
      () => {
        set({ error: "webgl_unavailable" });
        return null;
      },
    );
    return ready;
  }

  function renderNow(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    state.renderer?.render(toOperations(history.active));
  }

  function scheduleRender(): void {
    frame ||= requestAnimationFrame(renderNow);
  }

  function commit(): void {
    set({});
    renderNow();
  }

  // A slower, older load must not replace a newer one.
  let latestLoad = 0;

  async function show(id: number, blob: Blob, name: string): Promise<void> {
    const instance = await start();
    if (!instance) {
      if (id === latestLoad) set({ error: "webgl_unavailable" });
      return;
    }
    if (id !== latestLoad) return;
    if (instance.contextLost) {
      set({ error: "webgl_context_lost" });
      return;
    }
    set({ error: "" });
    try {
      const max = instance.maxTextureSize;
      const { bitmap, originalSize } = await decodeImage(blob, max);
      if (id !== latestLoad) {
        bitmap.close();
        return;
      }
      if (instance.contextLost) {
        bitmap.close();
        set({ error: "webgl_context_lost" });
        return;
      }
      instance.setImage(bitmap);
      history.clear();
      activeStroke = null;
      lastSample = null;
      set({
        imageSize: { width: bitmap.width, height: bitmap.height },
        fitting: true,
        notice: originalSize
          ? {
              original: originalSize,
              scaled: { width: bitmap.width, height: bitmap.height },
              max,
            }
          : null,
        wholeImageArmed: false,
        fileName: name,
        hasImage: true,
      });
      renderNow();
    } catch (e) {
      if (id === latestLoad) set({ error: errorCode(e) });
    }
  }

  function open(blob: Blob, name: string): Promise<void> {
    set({ loading: false });
    return show(++latestLoad, blob, name);
  }

  async function openUrl(url: URL): Promise<void> {
    if (state.renderer?.contextLost) {
      set({ error: "webgl_context_lost" });
      return;
    }
    const id = ++latestLoad;
    set({ loading: true, error: "" });
    try {
      await show(id, await fetchImage(url, proxyUrl), fileNameFromUrl(url));
    } catch (e) {
      if (id === latestLoad) set({ error: errorCode(e) });
    } finally {
      if (id === latestLoad) set({ loading: false });
    }
  }

  function blurEntireImage(): void {
    if (!state.hasImage) return;
    history.push({ kind: "whole", settings: { ...state.settings } });
    commit();
  }

  function beginStroke(point: Point, diameter: number, time = 0): void {
    if (!state.hasImage) return;
    if (state.wholeImageArmed) {
      set({ wholeImageArmed: false });
      blurEntireImage();
      return;
    }
    const settings = { ...state.settings };
    activeStroke = { diameter, points: [point] };
    lastSample = { point, time };
    if (state.tool === "eraser") {
      history.push({ kind: "erase", stroke: activeStroke });
    } else if (state.applicator === "spray") {
      activeStroke.softness = state.softness / 100;
      history.push({ kind: "spray", settings, stroke: activeStroke });
    } else if (state.applicator === "brush") {
      activeStroke.pincel = true;
      activeStroke.strength = [1];
      history.push({ kind: "brush", settings, stroke: activeStroke });
    } else {
      history.push({ kind: "brush", settings, stroke: activeStroke });
    }
    commit();
  }

  function extendStroke(point: Point, time = 0): void {
    if (!activeStroke) return;
    if (activeStroke.pincel && activeStroke.strength) {
      const previous = lastSample?.point ?? activeStroke.points.at(-1) ?? point;
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const elapsed = lastSample ? time - lastSample.time : 0;
      activeStroke.strength.push(speedStrength(distance, elapsed));
      lastSample = { point, time };
    }
    activeStroke.points.push(point);
    scheduleRender();
  }

  function endStroke(): void {
    if (!activeStroke) return;
    activeStroke = null;
    lastSample = null;
    renderNow();
  }

  function undo(): void {
    if (activeStroke || !history.undo()) return;
    commit();
  }

  function redo(): void {
    if (activeStroke || !history.redo()) return;
    commit();
  }

  function resizeBrush(factor: number): void {
    set({
      brushSize: Math.round(
        Math.min(state.maxBrush, Math.max(MIN_BRUSH, state.brushSize * factor)),
      ),
    });
  }

  function setViewport(size: ImageSize): void {
    set({ viewportSize: { width: size.width, height: size.height } });
  }

  function zoomIn(): void {
    set({ fitting: false, zoom: nextZoomIn(state.zoom) });
  }

  function zoomOut(): void {
    set({ fitting: false, zoom: nextZoomOut(state.zoom) });
  }

  function fitToScreen(): void {
    set({ fitting: true });
  }

  function actualSize(): void {
    set({ fitting: false, zoom: 1 });
  }

  function wheelZoom(deltaY: number): void {
    set({ fitting: false, zoom: wheelNextZoom(state.zoom, deltaY) });
  }

  async function download(): Promise<void> {
    const instance = state.renderer;
    if (!instance || !state.hasImage) return;
    if (instance.contextLost) {
      set({ error: "webgl_context_lost" });
      return;
    }
    set({ error: "" });
    const chosen = state.format;
    const name = exportFileName(
      state.fileName,
      exportFormats[chosen].extension,
    );
    try {
      downloadBlob(await encodeImage(instance.toCanvas(), chosen), name);
    } catch (e) {
      set({ error: errorCode(e) });
    }
  }

  function stop(): void {
    cancelAnimationFrame(frame);
    state.renderer?.destroy();
    set({ renderer: null });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    update: (inputs) => set(inputs),
    updateSettings: (settings) =>
      set({ settings: { ...state.settings, ...settings } }),
    start,
    stop,
    open,
    openUrl,
    blurEntireImage,
    beginStroke,
    extendStroke,
    endStroke,
    undo,
    redo,
    resizeBrush,
    setViewport,
    zoomIn,
    zoomOut,
    fitToScreen,
    actualSize,
    wheelZoom,
    download,
  };
}
