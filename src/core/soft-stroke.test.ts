import { describe, expect, it } from "vitest";
import {
  alphaAt,
  clampSoftness,
  dabPositions,
  gradientProfile,
} from "./soft-stroke";

describe("dab positions", () => {
  it("stamps one dab for a click without a drag", () => {
    expect(dabPositions([{ x: 4, y: 7 }], 0, 20)).toEqual([{ x: 4, y: 7 }]);
    expect(dabPositions([{ x: 4, y: 7 }], 1, 20)).toEqual([]);
  });

  it("spaces dabs a quarter diameter apart along a straight segment", () => {
    const dabs = dabPositions(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
      0,
      10,
    );
    expect(dabs).toHaveLength(17);
    expect(dabs[0]).toEqual({ x: 0, y: 0 });
    expect(dabs.at(-1)).toEqual({ x: 40, y: 0 });
    for (let i = 1; i < dabs.length; i++) {
      const previous = dabs[i - 1];
      const current = dabs[i];
      if (!previous || !current) throw new Error("missing dab");
      expect(current.x - previous.x).toBeCloseTo(2.5);
    }
  });

  it("only stamps the new segments when more points arrive", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
    ];
    const first = dabPositions(points, 0, 10);
    const next = dabPositions(points, 1, 10);
    expect(next.length).toBeGreaterThan(0);
    expect(next[0]).not.toEqual(first[0]);
    expect(next.at(-1)).toEqual({ x: 40, y: 40 });
  });

  it("is deterministic for the same input", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 13, y: 27 },
    ];
    expect(dabPositions(points, 0, 12)).toEqual(dabPositions(points, 0, 12));
  });
});

describe("gradient profile", () => {
  it("runs from full alpha at the centre to zero at the edge", () => {
    expect(alphaAt(0.6, 0)).toBe(1);
    expect(alphaAt(0.6, 1)).toBe(0);
  });

  it("never increases as the radius grows", () => {
    for (const softness of [0.2, 0.5, 1]) {
      const stops = gradientProfile(softness);
      for (let i = 1; i < stops.length; i++) {
        const previous = stops[i - 1];
        const current = stops[i];
        if (!previous || !current) throw new Error("missing stop");
        expect(current.alpha).toBeLessThanOrEqual(previous.alpha);
        expect(current.offset).toBeGreaterThan(previous.offset);
      }
    }
  });

  it("keeps softness 0 fully opaque to the edge", () => {
    expect(alphaAt(0, 0.99)).toBe(1);
  });

  it("feathers more as softness grows", () => {
    const low = alphaAt(0.2, 0.5);
    const high = alphaAt(0.8, 0.5);
    expect(high).toBeLessThan(low);
  });

  it("clamps out-of-range softness", () => {
    expect(clampSoftness(-1)).toBe(0);
    expect(clampSoftness(2)).toBe(1);
    expect(clampSoftness(Number.NaN)).toBe(0);
  });
});
