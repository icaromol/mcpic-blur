import { useSyncExternalStore } from "react";
import { savedTheme, saveTheme, showTheme, type Theme } from "../ui/theme-core";

let theme: Theme = savedTheme();
const listeners = new Set<() => void>();

export function applyTheme(): void {
  showTheme(theme);
}

export function chooseTheme(chosen: Theme): void {
  theme = chosen;
  for (const listener of listeners) listener();
  applyTheme();
  saveTheme(chosen);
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
