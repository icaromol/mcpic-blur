import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function stubPage(stored: string | null, systemPrefersDark: boolean) {
  const store = new Map<string, string>();
  if (stored !== null) store.set("theme", stored);
  const classes = new Set<string>();
  const root = {
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      toggle: (name: string, on: boolean) =>
        on ? classes.add(name) : classes.delete(name),
    },
  };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  vi.stubGlobal("matchMedia", () => ({ matches: systemPrefersDark }));
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
  return { store, classes };
}

async function load() {
  vi.resetModules();
  return import("./theme");
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the React theme", () => {
  it("starts from the stored choice", async () => {
    stubPage("dark", false);
    expect((await load()).currentTheme()).toBe("dark");
  });

  it("starts on system when nothing valid is stored", async () => {
    stubPage("sepia", false);
    expect((await load()).currentTheme()).toBe("system");
  });

  it("choosing a theme stores it, tells subscribers and sets the dark class", async () => {
    const { store, classes } = stubPage(null, false);
    const { chooseTheme, currentTheme } = await load();
    chooseTheme("dark");
    expect(currentTheme()).toBe("dark");
    expect(store.get("theme")).toBe("dark");
    expect(classes.has("dark")).toBe(true);
    chooseTheme("light");
    expect(classes.has("dark")).toBe(false);
  });

  it("system follows the system preference each time it is applied", async () => {
    const { classes } = stubPage(null, true);
    const { applyTheme } = await load();
    applyTheme();
    expect(classes.has("dark")).toBe(true);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    applyTheme();
    expect(classes.has("dark")).toBe(false);
  });

  it("keeps transitions off only until the styles are computed", async () => {
    const { classes } = stubPage(null, false);
    const { chooseTheme } = await load();
    chooseTheme("dark");
    expect(classes.has("theme-switching")).toBe(true);
    vi.runAllTimers();
    expect(classes.has("theme-switching")).toBe(false);
  });

  it("still switches when storage throws", async () => {
    const { classes } = stubPage(null, false);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("denied", "QuotaExceededError");
      },
    });
    const { chooseTheme, currentTheme } = await load();
    expect(currentTheme()).toBe("system");
    chooseTheme("dark");
    expect(currentTheme()).toBe("dark");
    expect(classes.has("dark")).toBe(true);
  });
});
