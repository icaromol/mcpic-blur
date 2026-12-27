import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlurEditor, type BlurEditorProps } from "./blur-editor";
import { setLocale } from "./i18n";

// Every editor starts as it is after a link failed to load.
vi.mock("./editor-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./editor-store")>();
  return {
    ...actual,
    createEditorStore: (proxyUrl?: string) => {
      const store = actual.createEditorStore(proxyUrl);
      store.update({ error: "load_failed" });
      return store;
    },
  };
});

async function render(...editors: BlurEditorProps[]): Promise<string[]> {
  // Fetches the Portuguese file, then leaves the page's language in English.
  await setLocale("pt-BR");
  await setLocale("en");
  return editors.map((props) =>
    renderToStaticMarkup(createElement(BlurEditor, props)),
  );
}

describe("the locale prop", () => {
  it("sets the language of one editor without touching another", async () => {
    await setLocale("pt-BR");
    await setLocale("en");

    const html = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(BlurEditor, { locale: "pt-BR" }),
        createElement(BlurEditor),
        createElement(BlurEditor, { locale: "en" }),
      ),
    );

    const languages = [...html.matchAll(/editor-app" lang="([^"]+)"/g)];
    expect(languages.map((match) => match[1])).toEqual(["pt-BR", "en", "en"]);
    expect(html).toContain("Não foi possível carregar a imagem desse link.");
  });

  it("wins over the page's language", async () => {
    await setLocale("pt-BR");

    const html = renderToStaticMarkup(
      createElement(BlurEditor, { locale: "en" }),
    );

    expect(html).toContain('lang="en"');
    expect(html).toContain("loaded from that link.");
  });

  it("follows the page's language when absent", async () => {
    await setLocale("pt-BR");

    const html = renderToStaticMarkup(createElement(BlurEditor));

    expect(html).toContain('lang="pt-BR"');
  });
});

describe("the linkErrorMessage prop", () => {
  it("replaces the link error of its own editor only", async () => {
    const [custom, standard] = await render(
      { linkErrorMessage: "Download the file and open it here." },
      {},
    );

    expect(custom).toContain("Download the file and open it here.");
    expect(custom).not.toContain("loaded from that link.");
    expect(standard).toContain("loaded from that link.");
  });
});
