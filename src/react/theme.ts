import { useSyncExternalStore } from "react";

export const themes = ["light", "dark", "system"] as const;
export type Theme = (typeof themes)[number];

// public/theme-init.js applies the stored choice before the first paint with the same rule.
const STORAGE_KEY = "theme";

function parseTheme(value: string | null): Theme {
  return themes.find((theme) => theme === value) ?? "system";
}

function savedTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "system";
  }
}

export const systemDark = (): MediaQueryList =>
  matchMedia("(prefers-color-scheme: dark)");

let theme: Theme = savedTheme();
const listeners = new Set<() => void>();

// Colors jump to the new theme: transitions are off until the new styles have been computed.
export function applyTheme(): void {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.toggle(
    "dark",
    theme === "dark" || (theme === "system" && systemDark().matches),
  );
  getComputedStyle(root).getPropertyValue("color");
  setTimeout(() => root.classList.remove("theme-switching"), 1);
}

export function chooseTheme(chosen: Theme): void {
  theme = chosen;
  for (const listener of listeners) listener();
  applyTheme();
  try {
    localStorage.setItem(STORAGE_KEY, chosen);
  } catch {
    // Private mode: the choice just doesn't persist.
  }
}

export function currentTheme(): Theme {
  return theme;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}
