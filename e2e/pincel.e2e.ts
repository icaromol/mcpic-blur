import { expect, type Page, test } from "@playwright/test";
import {
  type Decoded,
  decode,
  download,
  HEIGHT,
  openImage,
  setIntensity,
  WIDTH,
} from "./helpers";

const gray = (rgba: [number, number, number, number]) => rgba[0];

// In the checkerboard, (0,0)-(1,1) is black and (2,0)-(3,1) is white.
const originalValue = (x: number, y: number) =>
  (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 0 : 255;
const deviation = (image: Decoded, x: number, y: number) =>
  Math.abs(gray(image.pixel(x, y)) - originalValue(x, y));
const meanDeviation = (image: Decoded, xs: number[], y: number) =>
  xs.reduce((sum, x) => sum + deviation(image, x, y), 0) / xs.length;
const range = (from: number, to: number) => {
  const xs: number[] = [];
  for (let x = from; x <= to; x += 2) xs.push(x);
  return xs;
};

async function stroke(
  page: Page,
  from: [number, number],
  to: [number, number],
  stepDelay: number,
  steps = 20,
) {
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("Canvas not visible");
  const scale = box.width / WIDTH;
  const at = (x: number, y: number) => ({
    x: box.x + x * scale,
    y: box.y + y * scale,
  });
  const start = at(...from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const point = at(
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
    );
    await page.mouse.move(point.x, point.y);
    if (stepDelay > 0) await page.waitForTimeout(stepDelay);
  }
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await openImage(page, "checker");
  await setIntensity(page, 100);
  await page.getByRole("slider", { name: "Brush size" }).fill("40");
  await page
    .getByRole("radiogroup", { name: "Applicator" })
    .getByText("Brush", { exact: true })
    .click();
});

test("a Pincel stroke fades in at the start and out at the end", async ({
  page,
}) => {
  await stroke(page, [20, HEIGHT / 2], [180, HEIGHT / 2], 20);
  const image = await decode(page, await download(page));

  const middle = meanDeviation(image, range(95, 105), HEIGHT / 2);
  const start = meanDeviation(image, range(24, 32), HEIGHT / 2);
  const end = meanDeviation(image, range(168, 176), HEIGHT / 2);

  expect(middle).toBeGreaterThan(60);
  expect(middle).toBeGreaterThan(start + 40);
  expect(middle).toBeGreaterThan(end + 40);
});

test("a slower Pincel stroke lays down more effect than a faster one", async ({
  page,
}) => {
  await stroke(page, [20, 25], [180, 25], 50);
  await stroke(page, [20, 75], [180, 75], 0, 2);
  const image = await decode(page, await download(page));

  const slow = meanDeviation(image, range(70, 130), 25);
  const fast = meanDeviation(image, range(70, 130), 75);
  expect(slow).toBeGreaterThan(fast + 40);
});

test("a click paints one Pincel dab", async ({ page }) => {
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("Canvas not visible");
  const scale = box.width / WIDTH;
  await page.mouse.move(
    box.x + (WIDTH / 2) * scale,
    box.y + (HEIGHT / 2) * scale,
  );
  await page.mouse.down();
  await page.mouse.up();

  const image = await decode(page, await download(page));
  const painted = gray(image.pixel(WIDTH / 2, HEIGHT / 2));
  expect(painted).toBeGreaterThan(40);
  expect(painted).toBeLessThan(215);
});

test("the Pincel export is deterministic", async ({ page }) => {
  await stroke(page, [20, HEIGHT / 2], [180, HEIGHT / 2], 20);
  const first = await decode(page, await download(page));
  const second = await decode(page, await download(page));
  expect(second.bytes.equals(first.bytes)).toBe(true);
});

test("undo and redo treat one Pincel stroke as one operation", async ({
  page,
}) => {
  await stroke(page, [20, HEIGHT / 2], [180, HEIGHT / 2], 20);
  const point: [number, number] = [100, HEIGHT / 2];

  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  const undone = await decode(page, await download(page));
  expect(undone.pixel(...point)).toEqual([
    originalValue(...point),
    originalValue(...point),
    originalValue(...point),
    255,
  ]);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  await page.keyboard.press("ControlOrMeta+Shift+z");
  const redone = await decode(page, await download(page));
  expect(redone.pixel(...point)).not.toEqual(undone.pixel(...point));
});
