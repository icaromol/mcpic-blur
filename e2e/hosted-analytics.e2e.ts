import { expect, type Request, test } from "@playwright/test";
import { applyWholeImage, openImage } from "./helpers";

const SCRIPT = "/_vercel/insights/script.js";

test("the hosted build adds only the analytics script and sends nothing about the image", async ({
  page,
  context,
}) => {
  await page.route(`**${SCRIPT}`, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  const requests: Request[] = [];
  const errors: string[] = [];
  page.on("request", (request) => requests.push(request));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const found: string[] = [];
    Object.defineProperty(window, "__cspViolations", { value: found });
    document.addEventListener("securitypolicyviolation", (event) =>
      found.push(event.blockedURI),
    );
  });

  await page.goto("/");
  await openImage(page, "checker");
  await applyWholeImage(page);
  await expect
    .poll(() => requests.some((r) => r.url().endsWith(SCRIPT)))
    .toBe(true);

  const origin = new URL(page.url()).origin;
  const extra = requests
    .filter((r) => !r.url().startsWith("blob:") && !r.url().startsWith("data:"))
    .filter((r) => !r.url().startsWith(origin) || r.url().includes("_vercel"));
  expect(extra.map((r) => `${r.method()} ${r.url()}`)).toEqual([
    `GET ${origin}${SCRIPT}`,
  ]);
  expect(requests.filter((r) => r.method() !== "GET")).toEqual([]);

  const sent = await page.evaluate(() => {
    const queue =
      (window as unknown as { vaq?: [string, unknown][] }).vaq ?? [];
    const hook = queue.find(([name]) => name === "beforeSend")?.[1] as
      | ((event: { type: string; url: string }) => unknown)
      | undefined;
    return {
      pageview: hook?.({
        type: "pageview",
        url: `${location.origin}/?u=https://x.test/photo.png#blur`,
      }),
      custom: hook?.({ type: "event", url: `${location.origin}/` }),
    };
  });
  expect(sent.pageview).toEqual({ type: "pageview", url: `${origin}/` });
  expect(sent.custom).toBeNull();

  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __cspViolations: string[] }).__cspViolations,
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

const LINE = {
  en: "Your work stays in your browser. Your images stay private. We only count visits, anonymously.",
  "pt-BR":
    "Seu trabalho não sai do navegador. Suas imagens continuam privadas. Só contamos visitas, de forma anônima.",
};

for (const [locale, text] of Object.entries(LINE)) {
  test.describe(`browser in ${locale}`, () => {
    test.use({ locale });
    test("the hosted build shows the privacy line", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    });
  });
}
