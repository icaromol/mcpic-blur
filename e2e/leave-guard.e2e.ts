import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { applyWholeImage, openImage } from "./helpers";

const logo = (page: Page) =>
  page.getByRole("link", { name: "Blur My Image", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const stay = (page: Page) =>
  dialog(page).getByRole("button", { name: "Keep editing" });
const discard = (page: Page) =>
  dialog(page).getByRole("button", { name: "Leave and discard" });

async function edit(page: Page) {
  await openImage(page, "edge");
  await applyWholeImage(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("uploading only lets the logo go home without a prompt", async ({
  page,
}) => {
  await openImage(page, "edge");
  await logo(page).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("button", { name: "Choose an image" }),
  ).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test("the home logo navigates with no prompt", async ({ page }) => {
  await logo(page).click();
  await expect(page).toHaveURL("/");
  await expect(dialog(page)).toHaveCount(0);
});

test("with an edit the logo opens a prompt and Escape keeps the work", async ({
  page,
}) => {
  await edit(page);
  await logo(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await expect(logo(page)).toBeFocused();
});

test("Keep editing closes the prompt and keeps the work", async ({ page }) => {
  await edit(page);
  await logo(page).click();
  await stay(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await expect(logo(page)).toBeFocused();
});

test("clicking the backdrop keeps the editor", async ({ page }) => {
  await edit(page);
  await logo(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
});

test("Leave and discard goes home", async ({ page }) => {
  await edit(page);
  await logo(page).click();
  await discard(page).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("button", { name: "Choose an image" }),
  ).toBeVisible();
});

test("the prompt opens on the safe action and traps the keyboard focus", async ({
  page,
}) => {
  await edit(page);
  await logo(page).click();
  await expect(stay(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(discard(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(stay(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(discard(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(stay(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await expect(logo(page)).toBeFocused();
});

test("undoing every edit lets the logo go home without a prompt", async ({
  page,
}) => {
  await edit(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await logo(page).click();
  await expect(page).toHaveURL("/");
  await expect(dialog(page)).toHaveCount(0);
});

test("the prompt has no WCAG 2.2 AA violations in the light and dark themes", async ({
  page,
}) => {
  await edit(page);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await logo(page).click();
    await expect(dialog(page)).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .include("#app")
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
    await page.keyboard.press("Escape");
  }
});

for (const [name, size] of [
  ["a phone", { width: 390, height: 844 }],
  ["a desktop", { width: 1366, height: 768 }],
] as const) {
  test(`the prompt fits and starts on the safe action on ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await edit(page);
    await logo(page).click();
    await expect(stay(page)).toBeFocused();
    const rect = await dialog(page).boundingBox();
    if (!rect) throw new Error("Not visible");
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(size.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(size.height);
  });
}
