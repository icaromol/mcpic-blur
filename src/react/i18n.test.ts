import { afterEach, describe, expect, it, vi } from "vitest";

const STORAGE_KEY = "locale";

const saved = new Map<string, string>();
const storage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

// The Vue build compiles the message files into functions, so the English catalog is a fixture.
const english = {
  default: {
    language: { label: "Language" },
    toolbar: { undo: "Undo", brushSizeValue: "{size} px" },
    zoom: { percent: "{value}%" },
    notice: {
      downscaled: "This image is {width} × {height} px (max {max} px).",
    },
    errors: {
      decode_failed: "Not an image.",
      unknown: "Something went wrong.",
    },
  },
};

// Loads a fresh copy of the module with the pt-BR file mocked by `load`.
async function importWithPortuguese(load: () => Promise<unknown>) {
  vi.resetModules();
  vi.doMock("../i18n/messages/en.json", () => english);
  vi.doMock("../i18n/messages/pt-BR.json", load);
  const module = await import("./i18n");
  vi.stubGlobal("localStorage", storage);
  return module;
}

const portuguese = {
  default: {
    language: { label: "Idioma" },
    toolbar: { brushSizeValue: "{size} px" },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("../i18n/messages/en.json");
  vi.doUnmock("../i18n/messages/pt-BR.json");
  saved.clear();
});

describe("a locale file that fails to load", () => {
  const failing = async () => {
    throw new Error("Failed to fetch dynamically imported module");
  };

  it("keeps the current locale, and setLocale resolves", async () => {
    const { currentLocale, setLocale } = await importWithPortuguese(failing);

    await expect(setLocale("pt-BR")).resolves.toBe(false);

    expect(currentLocale()).toBe("en");
  });

  it("isn't saved as the user's choice", async () => {
    const { chooseLocale, currentLocale } = await importWithPortuguese(failing);

    await expect(chooseLocale("pt-BR")).resolves.toBe(false);

    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(currentLocale()).toBe("en");
  });

  it("tries the file again on the next choice", async () => {
    let attempts = 0;
    const { setLocale, currentLocale } = await importWithPortuguese(
      async () => {
        if (++attempts === 1) throw new Error("offline");
        return portuguese;
      },
    );

    await expect(setLocale("pt-BR")).resolves.toBe(false);
    await expect(setLocale("pt-BR")).resolves.toBe(true);

    expect(currentLocale()).toBe("pt-BR");
  });
});

describe("choosing a language", () => {
  it("applies and saves a locale that loads", async () => {
    const { chooseLocale, currentLocale } = await importWithPortuguese(
      async () => portuguese,
    );

    await expect(chooseLocale("pt-BR")).resolves.toBe(true);

    expect(currentLocale()).toBe("pt-BR");
    expect(storage.getItem(STORAGE_KEY)).toBe("pt-BR");
  });

  it("lets the last choice win when an earlier, slower one finishes after it", async () => {
    const gate = deferred();
    const { chooseLocale, currentLocale } = await importWithPortuguese(
      async () => {
        await gate.promise;
        return portuguese;
      },
    );

    const slow = chooseLocale("pt-BR");
    await expect(chooseLocale("en")).resolves.toBe(true);
    gate.resolve();

    await expect(slow).resolves.toBe(false);
    expect(currentLocale()).toBe("en");
    expect(storage.getItem(STORAGE_KEY)).toBe("en");
  });

  it("still applies the choice when the storage throws", async () => {
    const { chooseLocale, currentLocale } = await importWithPortuguese(
      async () => portuguese,
    );
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });

    await expect(chooseLocale("pt-BR")).resolves.toBe(true);

    expect(currentLocale()).toBe("pt-BR");
  });
});

describe("the saved locale", () => {
  it("is read from the storage", async () => {
    const { savedLocale } = await importWithPortuguese(async () => portuguese);
    saved.set(STORAGE_KEY, "pt-BR");

    expect(savedLocale()).toBe("pt-BR");
  });

  it("is null when the storage throws", async () => {
    const { savedLocale } = await importWithPortuguese(async () => portuguese);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });

    expect(savedLocale()).toBeNull();
  });
});

describe("translating", () => {
  it("fills in the named values", async () => {
    const { t } = await importWithPortuguese(async () => portuguese);

    expect(t("zoom.percent", { value: "141" })).toBe("141%");
    expect(
      t("notice.downscaled", { width: "12,000", height: "6,000", max: 4096 }),
    ).toBe("This image is 12,000 × 6,000 px (max 4096 px).");
    expect(t("zoom.percent")).toBe("%");
  });

  it("uses the current locale and falls back to English for a missing key", async () => {
    const { chooseLocale, t } = await importWithPortuguese(
      async () => portuguese,
    );

    expect(t("language.label")).toBe("Language");
    await chooseLocale("pt-BR");

    expect(t("language.label")).toBe("Idioma");
    expect(t("toolbar.brushSizeValue", { size: 40 })).toBe("40 px");
    expect(t("toolbar.undo")).toBe("Undo");
  });

  it("formats numbers for the current locale", async () => {
    const { chooseLocale, n } = await importWithPortuguese(
      async () => portuguese,
    );

    expect(n(12000)).toBe("12,000");
    await chooseLocale("pt-BR");
    expect(n(12000)).toBe("12.000");
  });
});

describe("error codes", () => {
  it("maps a known code to its message and anything else to the generic one", async () => {
    const { errorKey } = await importWithPortuguese(async () => portuguese);

    expect(errorKey("decode_failed")).toBe("errors.decode_failed");
    expect(errorKey("nope")).toBe("errors.unknown");
    expect(errorKey("toString")).toBe("errors.unknown");
  });
});
