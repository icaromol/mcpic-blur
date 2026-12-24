import { expect, type Page, test } from "@playwright/test";
import {
  type Decoded,
  decode,
  download,
  makePng,
  openImage,
  paint,
  setIntensity,
} from "./helpers";

const percent = (page: Page) => page.locator("#zoom-percent");
const viewport = (page: Page) => page.locator(".canvas-viewport");

async function openSized(page: Page, width: number, height: number) {
  await page.getByLabel("Image file").setInputFiles({
    name: `${width}x${height}.png`,
    mimeType: "image/png",
    buffer: await makePng(page, "edge", width, height),
  });
  await expect(
    page.getByRole("checkbox", { name: "Blur entire image" }),
  ).toBeEnabled();
}

const checkerValue = (x: number, y: number) =>
  (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 0 : 255;

function blurredHeight(image: Decoded, x: number): number {
  let count = 0;
  for (let y = 0; y < image.height; y++) {
    if (Math.abs(image.pixel(x, y)[0] - checkerValue(x, y)) > 40) count++;
  }
  return count;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("the zoom buttons change the percentage and stop at the limits", async ({
  page,
}) => {
  await openImage(page, "edge");
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  const zoomOut = page.getByRole("button", { name: "Zoom out" });

  await expect(percent(page)).toHaveText("100%");
  await zoomIn.click();
  await expect(percent(page)).toHaveText("141%");
  await zoomOut.click();
  await expect(percent(page)).toHaveText("100%");

  for (let i = 0; i < 20 && (await zoomIn.isEnabled()); i++)
    await zoomIn.click();
  await expect(percent(page)).toHaveText("800%");
  await expect(zoomIn).toBeDisabled();

  for (let i = 0; i < 40 && (await zoomOut.isEnabled()); i++)
    await zoomOut.click();
  await expect(percent(page)).toHaveText("10%");
  await expect(zoomOut).toBeDisabled();
});

test("the zoom keys work only while the canvas has focus", async ({ page }) => {
  await openSized(page, 1600, 1200);
  const fitted = await percent(page).textContent();

  await page.getByRole("application").focus();
  await page.keyboard.press("1");
  await expect(percent(page)).toHaveText("100%");
  await page.keyboard.press("=");
  await expect(percent(page)).toHaveText("141%");
  await page.keyboard.press("-");
  await expect(percent(page)).toHaveText("100%");
  await page.keyboard.press("+");
  await expect(percent(page)).toHaveText("141%");
  await page.keyboard.press("0");
  await expect(percent(page)).toHaveText(fitted ?? "");

  await page.getByLabel("Image URL").fill("");
  await page.getByLabel("Image URL").focus();
  await page.keyboard.press("1");
  await expect(percent(page)).toHaveText(fitted ?? "");
});

test("Space drag pans without painting", async ({ page }) => {
  await openSized(page, 1600, 1200);
  await page.getByRole("button", { name: "100% (actual size)" }).click();
  const canvas = page.getByRole("application");
  await canvas.focus();

  const box = await viewport(page).boundingBox();
  if (!box) throw new Error("Viewport not visible");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.keyboard.down("Space");
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x - 120, centre.y - 80, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Space");

  const scrolled = await viewport(page).evaluate((el) => ({
    left: el.scrollLeft,
    top: el.scrollTop,
  }));
  expect(scrolled.left).toBeGreaterThan(0);
  expect(scrolled.top).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("scrollbars appear when the image is larger than the viewport", async ({
  page,
}) => {
  await openSized(page, 1600, 1200);
  const overflow = () =>
    viewport(page).evaluate((el) => ({
      x: el.scrollWidth > el.clientWidth,
      y: el.scrollHeight > el.clientHeight,
    }));

  expect(await overflow()).toEqual({ x: false, y: false });
  await page.getByRole("button", { name: "100% (actual size)" }).click();
  expect(await overflow()).toEqual({ x: true, y: true });
});

test("export keeps the full resolution while zoomed", async ({ page }) => {
  await openSized(page, 1600, 1200);
  await page.getByRole("button", { name: "100% (actual size)" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(percent(page)).toHaveText("141%");

  const image = await decode(page, await download(page));
  expect(image.width).toBe(1600);
  expect(image.height).toBe(1200);
});

test("a stroke covers the same image area at 50%, 100% and 400%", async ({
  page,
}) => {
  const extents: number[] = [];
  for (const zoom of [50, 100, 400]) {
    await openImage(page, "checker");
    await setIntensity(page, 100);
    await page.getByRole("slider", { name: "Brush size" }).fill("40");
    await page.getByRole("button", { name: "100% (actual size)" }).click();
    if (zoom === 50) {
      await page.getByRole("button", { name: "Zoom out" }).click();
      await page.getByRole("button", { name: "Zoom out" }).click();
    }
    if (zoom === 400) {
      for (let i = 0; i < 4; i++)
        await page.getByRole("button", { name: "Zoom in" }).click();
    }
    await expect(percent(page)).toHaveText(`${zoom}%`);

    await paint(page, [100, 50], [100, 50]);
    extents.push(blurredHeight(await decode(page, await download(page)), 100));
  }

  for (const extent of extents) {
    expect(extent).toBeGreaterThan(30);
    expect(extent).toBeLessThan(50);
  }
  expect(Math.max(...extents) - Math.min(...extents)).toBeLessThanOrEqual(4);
});

test("the brush cursor matches the painted size at the current zoom", async ({
  page,
}) => {
  await openImage(page, "checker");
  await page.getByRole("slider", { name: "Brush size" }).fill("40");
  for (let i = 0; i < 4; i++)
    await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(percent(page)).toHaveText("400%");

  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("Canvas not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".brush-cursor")).toHaveCSS("width", "160px");
});

test("the wheel zooms over the canvas and Ctrl+wheel is left alone", async ({
  page,
}) => {
  await openImage(page, "edge");
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Canvas not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  await page.mouse.wheel(0, 100);
  await expect(percent(page)).toHaveText("86%");
  await page.mouse.wheel(0, -100);
  await expect(percent(page)).toHaveText("100%");

  const pageWidth = () => page.evaluate(() => window.innerWidth);
  const width = await pageWidth();

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 100);
  await page.keyboard.up("Control");
  await expect(percent(page)).toHaveText("100%");

  // Firefox zooms the whole page on Ctrl+wheel; leaving that zoom in place makes setViewportSize hang in later tests.
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(pageWidth).toBe(width);
});

test("fit recomputes when the window resizes", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openSized(page, 1600, 1200);
  const wide = Number.parseInt((await percent(page).textContent()) ?? "0", 10);

  await page.setViewportSize({ width: 820, height: 700 });
  await expect
    .poll(async () =>
      Number.parseInt((await percent(page).textContent()) ?? "0", 10),
    )
    .toBeLessThan(wide);
});
