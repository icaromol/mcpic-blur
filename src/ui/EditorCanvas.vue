<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import { toImagePoint } from "../core/brush-geometry";
import type { Point } from "../core/history";
import type { ImageSize } from "../core/image-size";
import { useTranslation } from "../i18n";
import { type CanvasCommand, canvasCommandFor } from "./shortcuts";

const props = defineProps<{
  canvas: HTMLCanvasElement;
  brushSize: number;
  zoom: number;
  imageSize: ImageSize;
}>();
const emit = defineEmits<{
  strokeStart: [point: Point, diameter: number, time: number];
  strokeMove: [point: Point, time: number];
  strokeEnd: [];
  command: [command: CanvasCommand];
  viewport: [size: ImageSize];
  zoomWheel: [deltaY: number];
}>();

const { t } = useTranslation();

const viewport = useTemplateRef<HTMLDivElement>("viewport");
const host = useTemplateRef<HTMLDivElement>("host");
const cursor = ref<{ x: number; y: number } | null>(null);
const spaceDown = ref(false);
const panning = ref(false);
let pointerId: number | null = null;
let panStart = { x: 0, y: 0, left: 0, top: 0 };
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  host.value?.prepend(props.canvas);
  const element = viewport.value;
  if (!element) return;
  const report = () =>
    emit("viewport", { width: element.clientWidth, height: element.clientHeight });
  report();
  resizeObserver = new ResizeObserver(report);
  resizeObserver.observe(element);
});

onBeforeUnmount(() => resizeObserver?.disconnect());

function toImage(event: PointerEvent): Point {
  return toImagePoint(
    event.clientX,
    event.clientY,
    props.canvas.width,
    props.canvas.getBoundingClientRect(),
  );
}

function trackCursor(event: PointerEvent) {
  const rect = host.value?.getBoundingClientRect();
  if (rect)
    cursor.value = { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onWheel(event: WheelEvent) {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  emit("zoomWheel", event.deltaY);
}

function onDown(event: PointerEvent) {
  if (event.button !== 0) return;
  if (spaceDown.value) {
    const element = viewport.value;
    if (!element) return;
    panning.value = true;
    panStart = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    host.value?.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }
  if (pointerId !== null) return;
  pointerId = event.pointerId;
  props.canvas.setPointerCapture(event.pointerId);
  emit("strokeStart", toImage(event), props.brushSize, event.timeStamp);
}

function onMove(event: PointerEvent) {
  trackCursor(event);
  if (panning.value) {
    const element = viewport.value;
    if (element) {
      element.scrollLeft = panStart.left - (event.clientX - panStart.x);
      element.scrollTop = panStart.top - (event.clientY - panStart.y);
    }
    return;
  }
  if (event.pointerId !== pointerId) return;
  for (const coalesced of event.getCoalescedEvents?.() ?? [event])
    emit("strokeMove", toImage(coalesced), coalesced.timeStamp);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === " " || event.code === "Space") {
    if (!event.repeat) spaceDown.value = true;
    event.preventDefault();
    return;
  }
  const command = canvasCommandFor(event);
  if (!command) return;
  event.preventDefault();
  emit("command", command);
}

function onKeyup(event: KeyboardEvent) {
  if (event.key !== " " && event.code !== "Space") return;
  spaceDown.value = false;
  event.preventDefault();
}

function onBlur() {
  spaceDown.value = false;
}

function onUp(event: PointerEvent) {
  if (panning.value) {
    panning.value = false;
    return;
  }
  if (event.pointerId !== pointerId) return;
  pointerId = null;
  emit("strokeEnd");
}
</script>

<template>
  <div class="canvas-frame">
    <div ref="viewport" class="canvas-viewport" @wheel="onWheel">
      <!-- biome-ignore-start lint/a11y/noNoninteractiveTabindex: role="application" is a focusable widget; the image needs focus for its single-key shortcuts (WCAG 2.1.4). -->
      <div
        ref="host"
        class="canvas-host"
        :class="{ pan: spaceDown, panning }"
        tabindex="0"
        role="application"
        :aria-label="t('canvas.label')"
        aria-keyshortcuts="B S E [ ] + = - _ 0 1"
        :style="{ width: `${imageSize.width * zoom}px`, height: `${imageSize.height * zoom}px` }"
        @keydown="onKeydown"
        @keyup="onKeyup"
        @blur="onBlur"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @pointerleave="cursor = null"
      >
        <div
          v-if="cursor && !spaceDown"
          class="brush-cursor"
          aria-hidden="true"
          :style="{ width: `${brushSize * zoom}px`, height: `${brushSize * zoom}px`, left: `${cursor.x}px`, top: `${cursor.y}px` }"
        />
      </div>
      <!-- biome-ignore-end lint/a11y/noNoninteractiveTabindex: see above -->
    </div>
  </div>
</template>

<style scoped>
/* Lets the suppression comments sit inside one root element without affecting layout. */
.canvas-frame {
  display: contents;
}

.canvas-viewport {
  display: flex;
  width: 100%;
  height: clamp(240px, 60svh, calc(100svh - 220px));
  overflow: auto;
}

.canvas-host {
  position: relative;
  flex: 0 0 auto;
  margin: auto;
  line-height: 0;
  cursor: none;
  touch-action: none;
  user-select: none;
}

.canvas-host.pan {
  cursor: grab;
}

.canvas-host.panning {
  cursor: grabbing;
}

.canvas-host :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
  background: repeating-conic-gradient(var(--checker) 0% 25%, transparent 0% 50%) 50% / 16px 16px;
}

.canvas-host:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.brush-cursor {
  position: absolute;
  border: 1px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px #000;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
</style>
