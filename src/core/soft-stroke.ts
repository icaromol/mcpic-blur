import type { Point } from "./history";

export interface GradientStop {
  offset: number;
  alpha: number;
}

export const DAB_SPACING_RATIO: number = 1 / 4;
export const GRADIENT_STEPS = 64;

export function clampSoftness(softness: number): number {
  if (!Number.isFinite(softness)) return 0;
  return Math.min(1, Math.max(0, softness));
}

// Dabs for the points not drawn yet, spaced a quarter diameter apart along each segment and
// always ending on the segment's last point. The shared joint is not stamped again, so a
// stroke drawn in one call and the same stroke drawn point by point place the same dabs.
export function dabPositions(
  points: readonly Point[],
  from: number,
  diameter: number,
): Point[] {
  const first = points[0];
  if (!first || from >= points.length) return [];
  if (points.length === 1) return from === 0 ? [{ ...first }] : [];

  const spacing = diameter * DAB_SPACING_RATIO;
  const dabs: Point[] = from === 0 ? [{ ...first }] : [];
  for (let i = Math.max(0, from - 1); i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0 || !(spacing > 0)) continue;
    const count = Math.ceil(length / spacing);
    for (let step = 1; step <= count; step++) {
      const t = step / count;
      dabs.push({ x: a.x + dx * t, y: a.y + dy * t });
    }
  }
  return dabs;
}

// Alpha at a fraction of the dab radius: 1 at the centre, 0 at the edge, a smoothstep ramp
// that starts nearer the centre as softness grows. Softness 0 keeps full alpha to the edge.
export function alphaAt(softness: number, radiusFraction: number): number {
  const s = clampSoftness(softness);
  const r = Math.min(1, Math.max(0, radiusFraction));
  const inner = 1 - s;
  if (r <= inner) return 1;
  const t = (r - inner) / (1 - inner);
  return 1 - t * t * (3 - 2 * t);
}

export function gradientProfile(
  softness: number,
  steps: number = GRADIENT_STEPS,
): GradientStop[] {
  const count = Math.max(1, Math.floor(steps));
  const stops: GradientStop[] = [];
  for (let i = 0; i <= count; i++) {
    const offset = i / count;
    stops.push({ offset, alpha: alphaAt(softness, offset) });
  }
  return stops;
}
