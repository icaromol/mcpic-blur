import { expect, type Page, test } from "@playwright/test";
import {
  type Decoded,
  decode,
  download,
  HEIGHT,
  openImage,
  paint,
  type Rgba,
  setIntensity,
} from "./helpers";

const gray = (rgba: Rgba) => rgba[0];
const editorCanvas = (page: Page) => page.getByRole("application");

// In the checkerboard, (0,0)-(1,1) is black and (2,0)-(3,1) is white.
const originalValue = (x: number, y: number) =>
  (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 0 : 255;
const isOriginalChecker = (value: number, x: number, y: number) =>
  value === originalValue(x, y);

// How far a pixel is from the original checker: larger means more blurred.
const deviation = (image: Decoded, x: number, y: number) =>
  Math.abs(gray(image.pixel(x, y)) - originalValue(x, y));
const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const rowDeviation = (image: Decoded, xs: number[], y: number) =>
  mean(xs.map((x) => deviation(image, x, y)));

const setSoftness = (page: Page, value: number) =>
  page.getByRole("slider", { name: "Softness" }).fill(String(value));

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await openImage(page, "checker");
  await setIntensity(page, 100);
  await page.getByRole("slider", { name: "Brush size" }).fill("40");
  await page
    .getByRole("radiogroup", { name: "Applicator" })
    .getByText("Spray", { exact: true })
    .click();
});

test("spray blurs only where you paint", async ({ page }) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const image = await decode(page, await download(page));
  const painted = gray(image.pixel(50, HEIGHT / 2));
  expect(painted).toBeGreaterThan(40);
  expect(painted).toBeLessThan(215);
  expect(isOriginalChecker(gray(image.pixel(180, 10)), 180, 10)).toBe(true);
});

test("the stroke edge is soft: the center is more blurred than the rim", async ({
  page,
}) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const image = await decode(page, await download(page));
  const xs = [40, 50, 60];
  const center = rowDeviation(image, xs, HEIGHT / 2);
  const rim = rowDeviation(image, xs, HEIGHT / 2 + 18);
  expect(center).toBeGreaterThan(60);
  expect(rim).toBeGreaterThan(0);
  expect(center).toBeGreaterThan(rim + 30);
});

test("undo and redo treat one spray stroke as one action", async ({ page }) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const point: [number, number] = [50, HEIGHT / 2];

  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  const undone = await decode(page, await download(page));
  expect(isOriginalChecker(gray(undone.pixel(...point)), ...point)).toBe(true);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  await page.keyboard.press("ControlOrMeta+Shift+z");
  const redone = await decode(page, await download(page));
  expect(isOriginalChecker(gray(redone.pixel(...point)), ...point)).toBe(false);
});

test("export is deterministic and matches the soft result", async ({
  page,
}) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const first = await decode(page, await download(page));
  const second = await decode(page, await download(page));
  expect(second.bytes.equals(first.bytes)).toBe(true);
  const center = gray(first.pixel(50, HEIGHT / 2));
  expect(center).toBeGreaterThan(40);
  expect(center).toBeLessThan(215);
});

test("a lower softness keeps the full blur closer to the stroke edge", async ({
  page,
}) => {
  await setSoftness(page, 0);
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const hard = await decode(page, await download(page));

  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await setSoftness(page, 100);
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const soft = await decode(page, await download(page));

  const xs = [40, 50, 60];
  const rim = HEIGHT / 2 + 16;
  expect(rowDeviation(hard, xs, HEIGHT / 2)).toBeGreaterThan(60);
  expect(rowDeviation(soft, xs, HEIGHT / 2)).toBeGreaterThan(60);
  expect(rowDeviation(hard, xs, rim)).toBeGreaterThan(
    rowDeviation(soft, xs, rim) + 20,
  );
});

test("changing softness after a stroke leaves the painted stroke unchanged", async ({
  page,
}) => {
  await setSoftness(page, 0);
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const before = await decode(page, await download(page));

  await setSoftness(page, 100);
  const after = await decode(page, await download(page));

  const points: [number, number][] = [
    [50, HEIGHT / 2],
    [40, HEIGHT / 2 + 16],
    [60, HEIGHT / 2 + 16],
    [50, HEIGHT / 2 + 10],
  ];
  for (const point of points)
    expect(after.pixel(...point)).toEqual(before.pixel(...point));
});

test("S selects Spray while the image has focus", async ({ page }) => {
  await page
    .getByRole("radiogroup", { name: "Applicator" })
    .getByText("Solid", { exact: true })
    .click();
  await editorCanvas(page).focus();
  await page.keyboard.press("s");
  await expect(page.getByRole("radio", { name: "Spray" })).toBeChecked();
});

test("S does nothing while focus is outside the image", async ({ page }) => {
  await page
    .getByRole("radiogroup", { name: "Applicator" })
    .getByText("Solid", { exact: true })
    .click();
  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("s");
  await expect(page.getByRole("radio", { name: "Solid" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Spray" })).not.toBeChecked();
});
