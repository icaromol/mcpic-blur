import { expect, test } from "@playwright/test";

const EN =
  "Links are fetched through our server. Files you open, drop or paste never leave your browser.";
const PT =
  "Links são buscados pelo nosso servidor. Arquivos que você abre, solta ou cola nunca saem do seu navegador.";
const TAGLINE_EN =
  "Blur all of an image or just the parts you paint. Image files never leave your device.";

const tip = (page: import("@playwright/test").Page) =>
  page.locator("#app").getByRole("tooltip");

test("the two notices show only on the info icon, on hover and on focus", async ({
  page,
}) => {
  await page.goto("/");
  const info = page.getByRole("button", { name: "Privacy notes" });
  await expect(tip(page)).toHaveCSS("opacity", "0");

  await info.hover();
  await expect(tip(page)).toHaveCSS("opacity", "1");
  await expect(tip(page)).toContainText(TAGLINE_EN);
  await expect(tip(page)).toContainText(EN);

  await page.mouse.move(5, 5);
  await expect(tip(page)).toHaveCSS("opacity", "0");

  await info.focus();
  await expect(tip(page)).toHaveCSS("opacity", "1");
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCSS("opacity", "0");
});

test("the hover tip stays open while the pointer is on it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Privacy notes" }).hover();
  await tip(page).hover();
  await expect(tip(page)).toHaveCSS("opacity", "1");
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("a tap opens the notices and a tap elsewhere closes them", async ({
    page,
  }) => {
    await page.goto("/");
    const info = page.getByRole("button", { name: "Privacy notes" });
    await expect(tip(page)).toHaveCSS("opacity", "0");

    await info.tap();
    await expect(info).toHaveAttribute("aria-expanded", "true");
    await expect(tip(page)).toHaveCSS("opacity", "1");
    await expect(tip(page)).toContainText(EN);

    await page.locator("h1").tap();
    await expect(info).toHaveAttribute("aria-expanded", "false");
    await expect(tip(page)).toHaveCSS("opacity", "0");
  });
});

test("the link field is described by the link notice", async ({ page }) => {
  await page.goto("/");
  const field = page.getByLabel("Image URL");
  const id = await page.locator("#app").getByText(EN).getAttribute("id");
  expect(id).toBeTruthy();
  await expect(field).toHaveAttribute("aria-describedby", id ?? "");
  await expect(field).toHaveAccessibleDescription(EN);
});

test("the notices follow the language", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Language").selectOption("pt-BR");

  await expect(page.getByLabel("URL da imagem")).toHaveAccessibleDescription(
    PT,
  );
  await expect(page.locator("#app").getByText(EN)).toHaveCount(0);
  await page.getByRole("button", { name: "Avisos de privacidade" }).hover();
  await expect(tip(page)).toContainText(PT);
});

const luminance = ([r, g, b]: number[]) => {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = (v ?? 0) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (lr ?? 0) + 0.7152 * (lg ?? 0) + 0.0722 * (lb ?? 0);
};

// axe can't resolve a background the tip floats over, so the ratio is computed from the two colors.
for (const scheme of ["light", "dark"] as const) {
  test(`the open tip has enough contrast in the ${scheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await page.getByRole("button", { name: "Privacy notes" }).hover();
    await expect(tip(page)).toHaveCSS("opacity", "1");

    const [text, background] = await tip(page).evaluate((el) => {
      const rgb = (value: string) =>
        (value.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
      const style = getComputedStyle(el);
      return [rgb(style.color), rgb(style.backgroundColor)];
    });
    const [light, dark] = [
      luminance(text ?? []),
      luminance(background ?? []),
    ].sort((a, b) => b - a);
    expect(((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
}
