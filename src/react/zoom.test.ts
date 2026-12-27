import { describe, expect, it } from "vitest";
import {
  atMaxZoom,
  atMinZoom,
  clampZoom,
  fitZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  wheelZoom,
  zoomIn,
  zoomOut,
  zoomPercent,
} from "./zoom";

describe("zoom math", () => {
  it("clamps the scale to the range", () => {
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(clampZoom(20)).toBe(MAX_ZOOM);
    expect(clampZoom(2)).toBe(2);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it("steps in and out by a factor of the square root of two", () => {
    expect(zoomIn(1)).toBeCloseTo(Math.SQRT2);
    expect(zoomOut(1)).toBeCloseTo(1 / Math.SQRT2);
    expect(zoomIn(MAX_ZOOM)).toBe(MAX_ZOOM);
    expect(zoomOut(MIN_ZOOM)).toBe(MIN_ZOOM);
  });

  it("reaches the common percentages from 100%", () => {
    expect(zoomPercent(zoomOut(zoomOut(1)))).toBe(50);
    expect(zoomPercent(zoomIn(zoomIn(zoomIn(zoomIn(1)))))).toBe(400);
  });

  it("fits the image inside the viewport without upscaling", () => {
    expect(
      fitZoom({ width: 4000, height: 3000 }, { width: 800, height: 600 }),
    ).toBe(0.2);
    expect(
      fitZoom({ width: 200, height: 100 }, { width: 800, height: 600 }),
    ).toBe(1);
    expect(
      fitZoom({ width: 4000, height: 3000 }, { width: 0, height: 0 }),
    ).toBe(1);
  });

  it("reports the percentage of the scale", () => {
    expect(zoomPercent(1)).toBe(100);
    expect(zoomPercent(0.255)).toBe(26);
  });

  it("zooms with the wheel delta and clamps", () => {
    expect(wheelZoom(1, 0)).toBe(1);
    expect(wheelZoom(1, 100)).toBeLessThan(1);
    expect(wheelZoom(1, -100)).toBeGreaterThan(1);
    expect(wheelZoom(MAX_ZOOM, -100)).toBe(MAX_ZOOM);
    expect(wheelZoom(MIN_ZOOM, 100)).toBe(MIN_ZOOM);
  });

  it("knows the limits", () => {
    expect(atMinZoom(MIN_ZOOM)).toBe(true);
    expect(atMaxZoom(MAX_ZOOM)).toBe(true);
    expect(atMinZoom(1)).toBe(false);
    expect(atMaxZoom(1)).toBe(false);
  });
});
