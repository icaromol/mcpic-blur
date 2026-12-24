import { expect, type Page, test } from "@playwright/test";
import {
  applyWholeImage,
  decode,
  download,
  HEIGHT,
  openImage,
  paint,
  type Rgba,
  setIntensity,
  WIDTH,
} from "./helpers";

const gray = (rgba: Rgba) => rgba[0];
const editorCanvas = (page: Page) => page.getByRole("application");
// In the checkerboard, (0,0)-(1,1) is black and (2,0)-(3,1) is white.
const isOriginalChecker = (value: number, x: number, y: number) =>
  value === ((Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 0 : 255);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await openImage(page, "checker");
  await setIntensity(page, 100);
  await page.getByRole("slider", { name: "Brush size" }).fill("40");
});

test("the brush blurs only where you paint", async ({ page }) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const image = await decode(page, await download(page));
  const painted = gray(image.pixel(50, HEIGHT / 2));
  expect(painted).toBeGreaterThan(40);
  expect(painted).toBeLessThan(215);
  expect(isOriginalChecker(gray(image.pixel(180, 10)), 180, 10)).toBe(true);
});

test("the brush reaches the full image width and the stroke covers it", async ({
  page,
}) => {
  const size = page.getByRole("slider", { name: "Brush size" });
  await expect(size).toHaveAttribute("max", String(WIDTH));
  await size.fill(String(WIDTH));
  await editorCanvas(page).focus();
  await page.keyboard.press("]");
  await expect(size).toHaveValue(String(WIDTH));

  await paint(page, [WIDTH / 2, HEIGHT / 2], [WIDTH / 2, HEIGHT / 2]);
  const image = await decode(page, await download(page));
  for (const x of [3, WIDTH / 2, WIDTH - 4])
    expect(
      isOriginalChecker(gray(image.pixel(x, HEIGHT / 2)), x, HEIGHT / 2),
    ).toBe(false);
});

test("a full-width brush is clipped at the image edge", async ({ page }) => {
  await page.getByRole("slider", { name: "Brush size" }).fill(String(WIDTH));
  await paint(page, [1, HEIGHT / 2], [1, HEIGHT / 2]);
  const image = await decode(page, await download(page));
  expect(
    isOriginalChecker(gray(image.pixel(50, HEIGHT / 2)), 50, HEIGHT / 2),
  ).toBe(false);
  expect(
    isOriginalChecker(
      gray(image.pixel(WIDTH - 20, HEIGHT / 2)),
      WIDTH - 20,
      HEIGHT / 2,
    ),
  ).toBe(true);
});

test("painting twice with the same setting doesn't compound", async ({
  page,
}) => {
  await page.locator("#app").getByText("Pixelate", { exact: true }).click();
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const once = await decode(page, await download(page));
  await paint(page, [80, HEIGHT / 2], [20, HEIGHT / 2]);
  const twice = await decode(page, await download(page));
  for (const x of [30, 45, 60])
    expect(twice.pixel(x, HEIGHT / 2)).toEqual(once.pixel(x, HEIGHT / 2));
});

test("the eraser brings back the original pixels", async ({ page }) => {
  await applyWholeImage(page);
  await editorCanvas(page).focus();
  await page.keyboard.press("e");
  await expect(page.getByRole("button", { name: "Eraser" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await paint(page, [120, HEIGHT / 2], [180, HEIGHT / 2]);

  const image = await decode(page, await download(page));
  expect(
    isOriginalChecker(gray(image.pixel(150, HEIGHT / 2)), 150, HEIGHT / 2),
  ).toBe(true);
  expect(isOriginalChecker(gray(image.pixel(30, 10)), 30, 10)).toBe(false);
});

test("undo and redo step through strokes", async ({ page }) => {
  await paint(page, [20, HEIGHT / 2], [80, HEIGHT / 2]);
  const point: [number, number] = [50, HEIGHT / 2];

  // Ctrl/Cmd shortcuts work with focus anywhere outside text fields.
  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  const undone = await decode(page, await download(page));
  expect(isOriginalChecker(gray(undone.pixel(...point)), ...point)).toBe(true);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  await page.keyboard.press("ControlOrMeta+Shift+z");
  const redone = await decode(page, await download(page));
  expect(isOriginalChecker(gray(redone.pixel(...point)), ...point)).toBe(false);
});

test("[ and ] resize the brush and B picks Blur with Solid while the image has focus", async ({
  page,
}) => {
  const size = page.getByRole("slider", { name: "Brush size" });
  await page.getByRole("button", { name: "Eraser" }).click();
  await editorCanvas(page).focus();
  await page.keyboard.press("]");
  await expect(size).toHaveValue("50");
  await page.keyboard.press("[");
  await page.keyboard.press("[");
  await expect(size).toHaveValue("32");
  await page.keyboard.press("b");
  await expect(
    page.getByRole("button", { name: "Blur", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: "Solid" })).toBeChecked();
});

test("single-key shortcuts do nothing while focus is outside the image", async ({
  page,
}) => {
  const size = page.getByRole("slider", { name: "Brush size" });
  await page.getByRole("checkbox", { name: "Blur entire image" }).focus();
  await page.keyboard.press("e");
  await page.keyboard.press("]");
  await expect(
    page.getByRole("button", { name: "Blur", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: "Solid" })).toBeChecked();
  await expect(size).toHaveValue("40");
});

test("the image can be reached with Tab and shows where focus is", async ({
  page,
}) => {
  const canvas = editorCanvas(page);
  await page.getByRole("radio", { name: "Gaussian" }).focus();
  for (
    let i = 0;
    i < 20 &&
    !(await canvas.evaluate((el: Element) => el === document.activeElement));
    i++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(canvas).toBeFocused();
  const outline = await canvas.evaluate(
    (el) => getComputedStyle(el).outlineStyle,
  );
  expect(outline).not.toBe("none");
});
