import type { Point } from "./history";

export interface PincelDab {
  x: number;
  y: number;
  alpha: number;
}

// The Pincel dab is a soft round stamp; only the speed and the taper change the mask.
export const PINCEL_SOFTNESS = 0.5;
export const PINCEL_MIN_STRENGTH = 0.08;
export const PINCEL_DAB_ALPHA = 0.45;
const SPEED_SCALE = 1.5;
const SPACING_RATIO = 0.35;
const TAPER_RATIO = 1.2;

// How strong the stroke is at a pointer speed, in image pixels per millisecond: slower lays
// down more effect, faster less, never below the floor so the stroke stays visible.
export function speedStrength(distance: number, elapsedMs: number): number {
  if (!(distance > 0)) return 1;
  if (!(elapsedMs > 0)) return PINCEL_MIN_STRENGTH;
  const strength = 1 / (1 + distance / elapsedMs / SPEED_SCALE);
  return Math.min(1, Math.max(PINCEL_MIN_STRENGTH, strength));
}

// Total path length in image pixels. Growth is stable, so a frame can compare it to the
// threshold below to decide whether the stroke's dabs are still settling.
export function pincelLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

// Once the stroke is at least twice the taper long, `spacing` and `taper` stop depending on
// the total length and the dab positions become fixed; shorter strokes are still moving.
export function pincelStableLength(diameter: number): number {
  return 2 * Math.max(0.5, diameter * TAPER_RATIO);
}

interface SplitDabs {
  dabs: PincelDab[];
  // Prefix of `dabs` whose alpha no longer depends on where the stroke ends (the start taper
  // and the body). The rest is the end taper, which moves as the stroke extends.
  stableCount: number;
}

function splitDabs(
  points: readonly Point[],
  strengths: readonly number[],
  diameter: number,
): SplitDabs {
  const first = points[0];
  if (!first) return { dabs: [], stableCount: 0 };
  const total = pincelLength(points);
  const base = Math.max(0.5, diameter * SPACING_RATIO);
  if (!(total > 0))
    return {
      dabs: [
        {
          x: first.x,
          y: first.y,
          alpha: PINCEL_DAB_ALPHA * (strengths[0] ?? 1),
        },
      ],
      stableCount: 1,
    };
  const spacing = Math.min(base, Math.max(total / 2, 0.01));
  const taper = Math.min(Math.max(0.5, diameter * TAPER_RATIO), total / 2);
  const stableEdge = total - taper;
  const dabs: PincelDab[] = [];
  let stableCount = 0;
  let traveled = 0;
  let next = spacing;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length <= 0) continue;
    const start = strengths[i] ?? strengths[0] ?? 1;
    const end = strengths[i + 1] ?? start;
    while (next < length) {
      const t = next / length;
      const along = traveled + next;
      const ramp = Math.min(1, along / taper, (total - along) / taper);
      if (ramp > 0) {
        dabs.push({
          x: a.x + dx * t,
          y: a.y + dy * t,
          alpha: PINCEL_DAB_ALPHA * (start + (end - start) * t) * ramp,
        });
        if (along <= stableEdge) stableCount = dabs.length;
      }
      next += spacing;
    }
    next -= length;
    traveled += length;
  }
  return { dabs, stableCount };
}

// Dabs for one stroke: spaced along the path, alpha from the pointer speed and a taper that
// fades the first and last short stretch. It depends only on the stroke, so the preview and
// the full-resolution export place the same dabs.
export function pincelDabs(
  points: readonly Point[],
  strengths: readonly number[],
  diameter: number,
): PincelDab[] {
  return splitDabs(points, strengths, diameter).dabs;
}

// Same dabs as `pincelDabs`, split into the part that is already final and the end taper that
// moves with the stroke, so the renderer can keep the settled dabs and only restamp the tip.
export function pincelDabsSplit(
  points: readonly Point[],
  strengths: readonly number[],
  diameter: number,
): { stable: PincelDab[]; tail: PincelDab[] } {
  const { dabs, stableCount } = splitDabs(points, strengths, diameter);
  return {
    stable: dabs.slice(0, stableCount),
    tail: dabs.slice(stableCount),
  };
}
