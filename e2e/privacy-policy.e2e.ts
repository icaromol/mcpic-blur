import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PATH = "/privacy-policy/";
const EN_TITLE = "Privacy policy | Blur My Image";
const EN_DESCRIPTION =
  "What Blur My Image keeps in your browser, what the hosted site counts with Vercel Web Analytics, and what a link sends through the proxy.";
const EN_H1 = "Privacy policy";
const PT_TITLE = "Política de privacidade | Blur My Image";
const PT_H1 = "Política de privacidade";

const enCopy = (page: Page) => page.locator('[data-copy="en"]');
const ptCopy = (page: Page) => page.locator('[data-copy="pt-BR"]');

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("its own head tags, one h1 and the English copy are in the HTML", async ({
    page,
  }) => {
    await page.goto(PATH);
    await expect(page).toHaveTitle(EN_TITLE);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      EN_DESCRIPTION,
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      EN_TITLE,
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN_H1);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Images stay in your browser",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Who runs the site" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-copy="en"] .effective-date'),
    ).toContainText("Effective date:");
    await expect(page.locator("body")).not.toContainText(/DRAFT/);
    await expect(page.locator("body")).not.toContainText(
      /Notes for the PM|Internal notes/,
    );
    await expect(
      page.getByRole("navigation", { name: "Use cases" }).locator("a"),
    ).toHaveCount(3);
    await expect(
      page.getByRole("navigation", { name: "Privacy" }).locator("a"),
    ).toHaveCount(4);
  });
});

test("the English browser shows the English copy", async ({ page }) => {
  await page.goto(PATH);
  await expect(page.locator("html")).toHaveAttribute("data-copy-lang", "en");
  await expect(enCopy(page).locator("h1")).toHaveText(EN_H1);
  await expect(enCopy(page).locator("h1")).toBeVisible();
  await expect(ptCopy(page).locator("h1")).toBeHidden();
  await expect(page).toHaveTitle(EN_TITLE);
  await expect(
    page
      .getByRole("navigation", { name: "Privacy" })
      .getByRole("link", { name: "Privacy policy" }),
  ).toHaveText("Privacy policy");
});

test("the Portuguese browser shows the Portuguese copy", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("locale", "pt-BR"));
  await page.goto(PATH);
  await expect(page.locator("html")).toHaveAttribute("data-copy-lang", "pt-BR");
  await expect(ptCopy(page).locator("h1")).toHaveText(PT_H1);
  await expect(ptCopy(page).locator("h1")).toBeVisible();
  await expect(enCopy(page).locator("h1")).toBeHidden();
  await expect(page).toHaveTitle(PT_TITLE);
  await expect(
    page
      .getByRole("navigation", { name: "Privacy" })
      .getByRole("link", { name: "Política de privacidade" }),
  ).toHaveText("Política de privacidade");
  await expect(page.locator("#app > [lang]")).toHaveAttribute("lang", "pt-BR");
});

test("the header switcher changes the copy without a reload", async ({
  page,
}) => {
  await page.goto(PATH);
  await expect(enCopy(page).locator("h1")).toBeVisible();
  await page.getByLabel("Language").selectOption("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("data-copy-lang", "pt-BR");
  await expect(ptCopy(page).locator("h1")).toBeVisible();
  await expect(enCopy(page).locator("h1")).toBeHidden();
  await page.getByLabel("Idioma").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("data-copy-lang", "en");
  await expect(enCopy(page).locator("h1")).toBeVisible();
});

test("the home links here and the link works", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "Read the privacy policy" });
  await expect(link).toHaveAttribute("href", PATH);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
  await expect(enCopy(page).locator("h1")).toHaveText(EN_H1);
});

test("the footer links here from every page", async ({ page }) => {
  for (const path of [
    "/",
    "/blur-license-plate/",
    "/blur-text-in-screenshot/",
    "/blur-face-in-photo/",
    "/privacy-check/",
  ]) {
    await page.goto(path);
    const link = page
      .getByRole("navigation", { name: "Privacy" })
      .getByRole("link", { name: "Privacy policy" });
    await expect(link).toHaveAttribute("href", PATH);
    await expect(link).toHaveText("Privacy policy");
  }
});

for (const locale of ["en", "pt-BR"] as const) {
  test(`the footer links to the check from every page in ${locale}`, async ({
    page,
  }) => {
    await page.addInitScript((l) => localStorage.setItem("locale", l), locale);
    const name =
      locale === "en"
        ? "Check for yourself what Blur My Image sends"
        : "Confira você mesmo o que o Blur My Image envia";
    for (const path of [
      "/",
      "/blur-license-plate/",
      "/blur-text-in-screenshot/",
      "/blur-face-in-photo/",
      "/privacy-check/",
      "/privacy-policy/",
    ]) {
      await page.goto(path);
      const link = page
        .getByRole("navigation", { name: "Privacy" })
        .getByRole("link", { name });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", "/privacy-check/");
      await expect(link).toHaveText(name);
    }
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`has no WCAG 2.2 AA violations in the ${scheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(PATH);
    await expect(page.getByText("Choose an image")).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });
}

for (const locale of ["en", "pt-BR"] as const) {
  test(`nothing runs past the right edge at 320 px in ${locale}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.addInitScript((l) => localStorage.setItem("locale", l), locale);
    await page.goto(PATH);
    await expect(page.locator("#app [lang] button").first()).toBeVisible();
    const past = (selector: string) =>
      page.evaluate(
        (s) =>
          [...document.querySelectorAll(s)]
            .filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5)
            .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
        selector,
      );
    expect(await past(".hero, .hero *")).toEqual([]);
    expect(await past("#app, #app *")).toEqual([]);
    expect(
      await past(".copy > section, .copy .section-head, .copy .prose > *"),
    ).toEqual([]);
    const overflowingProse = await page.evaluate(() =>
      [...document.querySelectorAll(".copy .prose")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent?.slice(0, 40) ?? ""),
    );
    expect(overflowingProse).toEqual([]);
  });
}

for (const locale of ["en", "pt-BR"] as const) {
  test(`loading the page and the app shifts nothing in ${locale}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript((l) => localStorage.setItem("locale", l), locale);
    await page.addInitScript(() => {
      const w = window as unknown as { shift: number };
      w.shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          };
          if (!shift.hadRecentInput) w.shift += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(PATH);
    await expect(page.locator("#app [lang] button").first()).toBeVisible();
    await page.evaluate(() =>
      document.querySelector(".site-footer")?.scrollIntoView(),
    );
    await page.waitForTimeout(500);
    const shift = await page.evaluate(
      () => (window as unknown as { shift: number }).shift,
    );
    expect(shift).toBe(0);
  });
}
