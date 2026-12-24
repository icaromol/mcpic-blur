import { describe, expect, it } from "vitest";
import type { EffectId, EffectSettings } from "./effect-catalog";
import type { Stroke } from "./history";
import {
  type RasterImage,
  type RasterOperation,
  renderOperations,
} from "./raster";

const SIZE = 100;

// Opaque checkerboard of 3 px squares, so every effect changes it.
function checker(size = SIZE): RasterImage {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 255 : 0;
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

const pixel = (image: RasterImage, x: number, y: number) => [
  ...image.data.subarray(
    (y * image.width + x) * 4,
    (y * image.width + x) * 4 + 4,
  ),
];

function changed(a: RasterImage, b: RasterImage): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (pixel(a, x, y).join() !== pixel(b, x, y).join()) out.push([x, y]);
    }
  }
  return out;
}

const settings = (effect: EffectId, intensity = 100): EffectSettings => ({
  effect,
  intensity,
  angle: 0,
});

const region = (effect: EffectId): RasterOperation => ({
  kind: "effect",
  settings: settings(effect),
  mask: { x: 20, y: 30, width: 40, height: 25 },
});

describe("renderOperations", () => {
  it.each(["gaussian", "pixelate", "motion"] as const)(
    "%s changes the region and nothing outside it",
    (effect) => {
      const image = checker();
      const pixels = changed(image, renderOperations(image, [region(effect)]));
      expect(pixels.length).toBeGreaterThan(300);
      for (const [x, y] of pixels) {
        expect(x >= 20 && x < 60 && y >= 30 && y < 55).toBe(true);
      }
      expect(image.data).toEqual(checker().data);
    },
  );

  it.each(["gaussian", "pixelate", "motion"] as const)(
    "%s of a region equals the same pixels of the whole image",
    (effect) => {
      const image = checker();
      const part = renderOperations(image, [region(effect)]);
      const whole = renderOperations(image, [
        { kind: "effect", settings: settings(effect), mask: "whole" },
      ]);
      for (let y = 30; y < 55; y++) {
        for (let x = 20; x < 60; x++) {
          expect(pixel(part, x, y)).toEqual(pixel(whole, x, y));
        }
      }
    },
  );

  it("gaussian smooths toward the mean and keeps a flat image flat", () => {
    const image = checker();
    const out = renderOperations(image, [region("gaussian")]);
    expect(pixel(out, 40, 42)[0]).toBeGreaterThan(90);
    expect(pixel(out, 40, 42)[0]).toBeLessThan(165);

    const flat = checker();
    flat.data.fill(200);
    const same = renderOperations(flat, [
      { kind: "effect", settings: settings("gaussian"), mask: "whole" },
    ]);
    expect(same.data).toEqual(flat.data);
  });

  it("pixelate fills each block with the sample at its top-left corner", () => {
    // Intensity 100 on a 100 px image: blocks of 8 px.
    const image = checker();
    const out = renderOperations(image, [
      { kind: "effect", settings: settings("pixelate"), mask: "whole" },
    ]);
    for (let y = 8; y < 16; y++) {
      for (let x = 16; x < 24; x++) {
        expect(pixel(out, x, y)).toEqual(pixel(out, 16, 8));
      }
    }
    const corner = [
      [15, 7],
      [16, 7],
      [15, 8],
      [16, 8],
    ].map(([x = 0, y = 0]) => pixel(image, x, y)[0] ?? 0);
    expect(pixel(out, 16, 8)[0]).toBe(
      Math.round(corner.reduce((a, b) => a + b) / 4),
    );
  });

  it("motion at angle 0 smears horizontally only", () => {
    const image = checker();
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = y % 2 ? 255 : 0;
        image.data.set([v, v, v, 255], (y * SIZE + x) * 4);
      }
    }
    const out = renderOperations(image, [region("motion")]);
    expect(changed(image, out)).toEqual([]);
  });

  it("paints hard, soft and Pincel strokes", () => {
    const image = checker();
    const paint = (stroke: Stroke) =>
      renderOperations(image, [
        { kind: "effect", settings: settings("gaussian"), mask: [stroke] },
      ]);
    const points = [
      { x: 30, y: 50 },
      { x: 70, y: 50 },
    ];
    const hard = changed(image, paint({ diameter: 20, points }));
    expect(hard.length).toBeGreaterThan(800);
    for (const [x, y] of hard) {
      const nearest = Math.min(70, Math.max(30, x + 0.5));
      expect(Math.hypot(x + 0.5 - nearest, y + 0.5 - 50)).toBeLessThanOrEqual(
        10,
      );
    }

    const soft = paint({ diameter: 20, points, softness: 1 });
    const edge = Math.abs(
      (pixel(soft, 50, 41)[0] ?? 0) - (pixel(image, 50, 41)[0] ?? 0),
    );
    expect(edge).toBeLessThan(20);
    expect(pixel(soft, 50, 50)).not.toEqual(pixel(image, 50, 50));

    const pincel = paint({
      diameter: 20,
      points,
      pincel: true,
      strength: [1, 1],
    });
    expect(changed(image, pincel).length).toBeGreaterThan(300);

    const click = changed(
      image,
      paint({ diameter: 10, points: [{ x: 50, y: 50 }] }),
    );
    expect(click.length).toBeGreaterThan(30);
  });

  it("restore brings back the original pixels", () => {
    const image = checker();
    const out = renderOperations(image, [
      { kind: "effect", settings: settings("gaussian"), mask: "whole" },
      {
        kind: "restore",
        mask: [{ diameter: 30, points: [{ x: 50, y: 50 }] }],
      },
    ]);
    expect(pixel(out, 50, 50)).toEqual(pixel(image, 50, 50));
    expect(pixel(out, 5, 5)).not.toEqual(pixel(image, 5, 5));
  });

  it("keeps alpha, and does not bleed the colour of invisible pixels", () => {
    const image = checker();
    for (let i = 0; i < image.data.length; i += 4) {
      const left = (i / 4) % SIZE < 50;
      image.data.set(left ? [255, 0, 0, 0] : [0, 0, 255, 128], i);
    }
    const out = renderOperations(image, [
      { kind: "effect", settings: settings("gaussian"), mask: "whole" },
    ]);
    const [r, , b, a] = pixel(out, 50, 50);
    expect(r).toBe(0);
    expect(b).toBe(255);
    expect(a).toBeGreaterThan(20);
    expect(a).toBeLessThan(110);
  });

  it("ignores a mask outside the image and rejects wrong pixel data", () => {
    const image = checker();
    const out = renderOperations(image, [
      {
        kind: "effect",
        settings: settings("gaussian"),
        mask: { x: 200, y: 0, width: 10, height: 10 },
      },
      {
        kind: "effect",
        settings: settings("gaussian"),
        mask: { x: 10, y: 10, width: 0, height: 10 },
      },
      { kind: "restore", mask: [] },
    ]);
    expect(out.data).toEqual(image.data);
    expect(() =>
      renderOperations({ width: 2, height: 2, data: image.data }, []),
    ).toThrow(RangeError);
  });
});
