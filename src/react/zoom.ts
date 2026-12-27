export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;
export const ZOOM_STEP = Math.SQRT2;
const WHEEL_SENSITIVITY = 0.0015;
const EPSILON = 1e-9;

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

export function fitZoom(image: Size, viewport: Size): number {
  if (
    image.width <= 0 ||
    image.height <= 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0
  )
    return 1;
  return clampZoom(
    Math.min(1, viewport.width / image.width, viewport.height / image.height),
  );
}

export function zoomIn(scale: number): number {
  return clampZoom(scale * ZOOM_STEP);
}

export function zoomOut(scale: number): number {
  return clampZoom(scale / ZOOM_STEP);
}

export function wheelZoom(scale: number, deltaY: number): number {
  return clampZoom(scale * Math.exp(-deltaY * WHEEL_SENSITIVITY));
}

export function zoomPercent(scale: number): number {
  return Math.round(scale * 100);
}

export function atMinZoom(scale: number): boolean {
  return scale <= MIN_ZOOM + EPSILON;
}

export function atMaxZoom(scale: number): boolean {
  return scale >= MAX_ZOOM - EPSILON;
}
