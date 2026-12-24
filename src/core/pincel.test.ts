import { describe, expect, it } from "vitest";
import {
  PINCEL_DAB_ALPHA,
  PINCEL_MIN_STRENGTH,
  pincelDabs,
  pincelDabsSplit,
  pincelLength,
  pincelStableLength,
  speedStrength,
} from "./pincel";

const line = (length: number) => [
  { x: 0, y: 0 },
  { x: length, y: 0 },
];

describe("pointer speed strength", () => {
  it("lays down more effect the slower the pointer moves", () => {
    const slow = speedStrength(1, 50);
    const medium = speedStrength(1, 5);
    const fast = speedStrength(10, 1);
    expect(slow).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(fast);
  });

  it("stays within the floor and full strength", () => {
    expect(speedStrength(0, 10)).toBe(1);
    expect(speedStrength(1000, 1)).toBe(PINCEL_MIN_STRENGTH);
    expect(speedStrength(1, 0)).toBe(PINCEL_MIN_STRENGTH);
    expect(speedStrength(0.01, 1000)).toBeLessThanOrEqual(1);
  });
});

describe("pincel dabs", () => {
  it("paints one dab for a click without a drag", () => {
    const dabs = pincelDabs([{ x: 4, y: 7 }], [1], 20);
    expect(dabs).toHaveLength(1);
    expect(dabs[0]).toMatchObject({ x: 4, y: 7 });
    expect(dabs[0]?.alpha).toBeCloseTo(PINCEL_DAB_ALPHA);
  });

  it("tapers the start and the end and keeps the middle strong", () => {
    const dabs = pincelDabs(line(200), [1, 1], 20);
    expect(dabs.length).toBeGreaterThan(4);
    const middle = dabs[Math.floor(dabs.length / 2)];
    const first = dabs[0];
    const last = dabs.at(-1);
    if (!middle || !first || !last) throw new Error("missing dab");
    expect(middle.alpha).toBeCloseTo(PINCEL_DAB_ALPHA);
    expect(first.alpha).toBeLessThan(middle.alpha / 2);
    expect(last.alpha).toBeLessThan(middle.alpha / 2);
  });

  it("makes a slower stroke stronger than a faster one at the same spot", () => {
    const slow = pincelDabs(line(200), [0.9, 0.9], 20);
    const fast = pincelDabs(line(200), [0.2, 0.2], 20);
    const slowMiddle = slow[Math.floor(slow.length / 2)];
    const fastMiddle = fast[Math.floor(fast.length / 2)];
    if (!slowMiddle || !fastMiddle) throw new Error("missing dab");
    expect(slowMiddle.alpha).toBeGreaterThan(fastMiddle.alpha * 2);
  });

  it("stays inside the stroke's bounding box", () => {
    for (const dab of pincelDabs(line(120), [1, 1], 16)) {
      expect(dab.x).toBeGreaterThan(0);
      expect(dab.x).toBeLessThan(120);
      expect(dab.y).toBe(0);
    }
  });

  it("is deterministic for the same stroke", () => {
    const points = [
      { x: 3, y: 9 },
      { x: 47, y: 61 },
      { x: 90, y: 12 },
    ];
    expect(pincelDabs(points, [1, 0.4, 0.7], 24)).toEqual(
      pincelDabs(points, [1, 0.4, 0.7], 24),
    );
  });

  it("still paints a very short stroke", () => {
    const dabs = pincelDabs(
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
      ],
      [1, 1],
      20,
    );
    expect(dabs).toHaveLength(1);
    expect(dabs[0]?.alpha).toBeGreaterThan(0);
  });
});

// A stroke sampled point by point along a straight line, as the pointer would.
const grown = (length: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: (length * i) / steps,
    y: 0,
  }));

describe("pincel dab split", () => {
  it("splits exactly the same dabs the full stroke would stamp", () => {
    const points = grown(300, 40);
    const strengths = points.map(() => 0.8);
    const full = pincelDabs(points, strengths, 20);
    const { stable, tail } = pincelDabsSplit(points, strengths, 20);
    expect([...stable, ...tail]).toEqual(full);
    expect(stable.length + tail.length).toBe(full.length);
  });

  it("keeps the moving end taper separate from the settled dabs", () => {
    const points = grown(400, 40);
    const strengths = points.map(() => 1);
    const { stable, tail } = pincelDabsSplit(points, strengths, 20);
    expect(tail.length).toBeGreaterThan(0);
    expect(stable.length).toBeGreaterThan(tail.length * 3);
    // The settled dabs are the ones whose alpha no longer depends on the stroke length.
    const full = pincelDabs(points, strengths, 20);
    for (let i = 0; i < stable.length; i++) {
      expect(stable[i]?.alpha).toBeCloseTo(full[i]?.alpha ?? Number.NaN);
    }
  });

  it("reports length and the length above which the dabs settle", () => {
    expect(pincelLength(line(120))).toBeCloseTo(120);
    expect(pincelStableLength(20)).toBeGreaterThan(2 * 20 * 0.35);
  });

  // Incremental benchmark for BMI-162: restamping only the settled dabs and the tip must touch
  // far fewer dabs than restamping the whole stroke every frame, and land on the same result.
  it("restamps O(n) dabs over a growing stroke instead of O(n²)", () => {
    const all = grown(1200, 60);
    const strengths = all.map(() => 1);
    const diameter = 24;
    const stableLength = pincelStableLength(diameter);
    let oldDabs = 0;
    let newDabs = 0;
    let committed: ReturnType<typeof pincelDabsSplit>["stable"] = [];
    for (let frame = 1; frame <= all.length; frame++) {
      const points = all.slice(0, frame);
      const full = pincelDabs(points, strengths, diameter);
      oldDabs += full.length;
      if (pincelLength(points) < stableLength) {
        // Below the threshold the renderer does a full redraw (a few dabs).
        newDabs += full.length;
        committed = [];
        continue;
      }
      const { stable, tail } = pincelDabsSplit(points, strengths, diameter);
      // The settled dabs a frame already committed stay a prefix of the next frame's.
      expect(stable.slice(0, committed.length)).toEqual(committed);
      newDabs += stable.length - committed.length + tail.length;
      committed = stable;
      expect(tail.length).toBeLessThan(8);
    }
    // The last frame's stable dabs plus its tail are exactly what the full stroke stamps.
    const final = pincelDabsSplit(all, strengths, diameter);
    expect(committed).toEqual(final.stable);
    expect([...final.stable, ...final.tail]).toEqual(
      pincelDabs(all, strengths, diameter),
    );
    expect(newDabs).toBeLessThan(oldDabs / 4);
  });
});
