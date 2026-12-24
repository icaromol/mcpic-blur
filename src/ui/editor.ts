import { computed, reactive, ref, shallowRef, watch } from "vue";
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
} from "./zoom";

export type Tool = "blur" | "eraser";
export type Applicator = "solid" | "brush" | "spray";

export const MIN_BRUSH = 4;
const UNLOADED_MAX_BRUSH = 400;

export interface DownscaleNotice {
  original: ImageSize;
  scaled: ImageSize;
  max: number;
}

const PROXY_URL = import.meta.env.VITE_PROXY_URL || "/api/image";

function fileNameFromUrl(url: URL): string {
  return decodeURIComponent(url.pathname.split("/").pop() ?? "") || "image";
}

export function useEditor() {
  const renderer = shallowRef<Renderer | null>(null);
  const history = new History();
  // History is a plain object; bumping this makes computed values re-read it.
  const revision = ref(0);

  const settings = reactive<EffectSettings>({
    effect: "gaussian",
    intensity: 50,
    angle: 0,
  });
  const tool = ref<Tool>("blur");
  const applicator = ref<Applicator>("solid");
  const wholeImageArmed = ref(false);
  const brushSize = ref(40);
  const softness = ref(50);
  const format = ref<ExportFormat>("png");

  const fileName = ref("");
  const hasImage = ref(false);
  const loading = ref(false);
  const error = ref("");
  const notice = ref<DownscaleNotice | null>(null);

  const imageSize = reactive<ImageSize>({ width: 0, height: 0 });
  const viewportSize = reactive<ImageSize>({ width: 0, height: 0 });
  const zoom = ref(1);
  const fitting = ref(true);
  const fitScale = computed(() => fitZoom(imageSize, viewportSize));
  watch(fitScale, (scale) => {
    if (fitting.value) zoom.value = scale;
  });
  const zoomPercentValue = computed(() => zoomPercent(zoom.value));
  const canZoomIn = computed(() => !atMaxZoom(zoom.value));
  const canZoomOut = computed(() => !atMinZoom(zoom.value));

  // The brush is in source-image pixels, so the widest stroke that still fits the screen
  // is the visible width divided by the zoom. It never goes past the image width.
  const maxBrush = computed(() => {
    if (imageSize.width <= 0) return UNLOADED_MAX_BRUSH;
    if (viewportSize.width <= 0 || zoom.value <= 0)
      return Math.max(MIN_BRUSH, imageSize.width);
    return Math.max(
      MIN_BRUSH,
      Math.min(imageSize.width, Math.round(viewportSize.width / zoom.value)),
    );
  });
  watch(maxBrush, (max) => {
    if (brushSize.value > max) brushSize.value = max;
  });

  const canUndo = computed(() => revision.value >= 0 && history.canUndo);
  const canRedo = computed(() => revision.value >= 0 && history.canRedo);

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
          error.value = "webgl_context_lost";
        });
        instance.canvas.addEventListener("webglcontextrestored", () => {
          if (error.value === "webgl_context_lost") error.value = "";
        });
        renderer.value = instance;
        return instance;
      },
      () => {
        error.value = "webgl_unavailable";
        return null;
      },
    );
    return ready;
  }

  function renderNow(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    renderer.value?.render(toOperations(history.active));
  }

  function scheduleRender(): void {
    frame ||= requestAnimationFrame(renderNow);
  }

  function commit(): void {
    revision.value++;
    renderNow();
  }

  // A slower, older load must not replace a newer one.
  let latestLoad = 0;

  async function show(id: number, blob: Blob, name: string): Promise<void> {
    const instance = await start();
    if (!instance) {
      if (id === latestLoad) error.value = "webgl_unavailable";
      return;
    }
    if (id !== latestLoad) return;
    if (instance.contextLost) {
      error.value = "webgl_context_lost";
      return;
    }
    error.value = "";
    try {
      const max = instance.maxTextureSize;
      const { bitmap, originalSize } = await decodeImage(blob, max);
      if (id !== latestLoad) {
        bitmap.close();
        return;
      }
      if (instance.contextLost) {
        bitmap.close();
        error.value = "webgl_context_lost";
        return;
      }
      instance.setImage(bitmap);
      imageSize.width = bitmap.width;
      imageSize.height = bitmap.height;
      fitting.value = true;
      zoom.value = fitScale.value;
      notice.value = originalSize
        ? {
            original: originalSize,
            scaled: { width: bitmap.width, height: bitmap.height },
            max,
          }
        : null;
      history.clear();
      activeStroke = null;
      lastSample = null;
      wholeImageArmed.value = false;
      fileName.value = name;
      hasImage.value = true;
      commit();
    } catch (e) {
      if (id === latestLoad) error.value = errorCode(e);
    }
  }

  function open(blob: Blob, name: string): Promise<void> {
    loading.value = false;
    return show(++latestLoad, blob, name);
  }

  async function openUrl(url: URL): Promise<void> {
    if (renderer.value?.contextLost) {
      error.value = "webgl_context_lost";
      return;
    }
    const id = ++latestLoad;
    loading.value = true;
    error.value = "";
    try {
      await show(id, await fetchImage(url, PROXY_URL), fileNameFromUrl(url));
    } catch (e) {
      if (id === latestLoad) error.value = errorCode(e);
    } finally {
      if (id === latestLoad) loading.value = false;
    }
  }

  function blurEntireImage(): void {
    if (!hasImage.value) return;
    history.push({ kind: "whole", settings: { ...settings } });
    commit();
  }

  function beginStroke(point: Point, diameter: number, time = 0): void {
    if (!hasImage.value) return;
    if (wholeImageArmed.value) {
      wholeImageArmed.value = false;
      blurEntireImage();
      return;
    }
    activeStroke = { diameter, points: [point] };
    lastSample = { point, time };
    if (tool.value === "eraser") {
      history.push({ kind: "erase", stroke: activeStroke });
    } else if (applicator.value === "spray") {
      activeStroke.softness = softness.value / 100;
      history.push({
        kind: "spray",
        settings: { ...settings },
        stroke: activeStroke,
      });
    } else if (applicator.value === "brush") {
      activeStroke.pincel = true;
      activeStroke.strength = [1];
      history.push({
        kind: "brush",
        settings: { ...settings },
        stroke: activeStroke,
      });
    } else {
      history.push({
        kind: "brush",
        settings: { ...settings },
        stroke: activeStroke,
      });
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
    brushSize.value = Math.round(
      Math.min(maxBrush.value, Math.max(MIN_BRUSH, brushSize.value * factor)),
    );
  }

  function setViewport(size: ImageSize): void {
    viewportSize.width = size.width;
    viewportSize.height = size.height;
  }

  function zoomIn(): void {
    fitting.value = false;
    zoom.value = nextZoomIn(zoom.value);
  }

  function zoomOut(): void {
    fitting.value = false;
    zoom.value = nextZoomOut(zoom.value);
  }

  function fitToScreen(): void {
    fitting.value = true;
    zoom.value = fitScale.value;
  }

  function actualSize(): void {
    fitting.value = false;
    zoom.value = 1;
  }

  function wheelZoom(deltaY: number): void {
    fitting.value = false;
    zoom.value = wheelNextZoom(zoom.value, deltaY);
  }

  async function download(): Promise<void> {
    const instance = renderer.value;
    if (!instance || !hasImage.value) return;
    if (instance.contextLost) {
      error.value = "webgl_context_lost";
      return;
    }
    error.value = "";
    const chosen = format.value;
    const name = exportFileName(
      fileName.value,
      exportFormats[chosen].extension,
    );
    try {
      downloadBlob(await encodeImage(instance.toCanvas(), chosen), name);
    } catch (e) {
      error.value = errorCode(e);
    }
  }

  function stop(): void {
    cancelAnimationFrame(frame);
    renderer.value?.destroy();
    renderer.value = null;
  }

  return {
    renderer,
    settings,
    tool,
    applicator,
    wholeImageArmed,
    brushSize,
    maxBrush,
    softness,
    format,
    fileName,
    hasImage,
    loading,
    error,
    notice,
    imageSize,
    zoom,
    zoomPercent: zoomPercentValue,
    canZoomIn,
    canZoomOut,
    canUndo,
    canRedo,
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

export type Editor = ReturnType<typeof useEditor>;
