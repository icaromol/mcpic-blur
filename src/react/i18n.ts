import { useSyncExternalStore } from "react";
import { DEFAULT_LOCALE, type Locale } from "../i18n/locales";
import en from "../i18n/messages/en.json";

export type MessageSchema = typeof en;

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

export type MessageKey = Paths<MessageSchema>;

interface Tree {
  [key: string]: string | Tree;
}

const STORAGE_KEY = "locale";

const catalogs = new Map<string, Tree>([[DEFAULT_LOCALE, en]]);
const listeners = new Set<() => void>();
let current: Locale = DEFAULT_LOCALE;

const loaders = import.meta.glob<{ default: MessageSchema }>([
  "../i18n/messages/*.json",
  "!../i18n/messages/en.json",
]);

async function loadLocale(locale: Locale): Promise<void> {
  if (catalogs.has(locale)) return;
  const load = loaders[`../i18n/messages/${locale}.json`];
  if (load) catalogs.set(locale, (await load()).default);
}

let latestSelection = 0;

// A locale file that fails to load leaves the current locale in place, so the page still mounts.
// A selection that a newer one overtook while loading applies nothing and returns false.
export async function setLocale(locale: Locale): Promise<boolean> {
  const selection = ++latestSelection;
  try {
    await loadLocale(locale);
  } catch {
    return false;
  }
  if (selection !== latestSelection) return false;
  if (current !== locale) {
    current = locale;
    for (const listener of listeners) listener();
  }
  return true;
}

export function savedLocale(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function chooseLocale(locale: Locale): Promise<boolean> {
  if (!(await setLocale(locale))) return false;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Private mode: the choice just doesn't persist.
  }
  return true;
}

export function currentLocale(): Locale {
  return current;
}

export function errorKey(code: string): MessageKey {
  return Object.hasOwn(en.errors, code)
    ? (`errors.${code}` as MessageKey)
    : "errors.unknown";
}

function lookup(locale: string, key: string): string | undefined {
  let node: string | Tree | undefined = catalogs.get(locale);
  for (const part of key.split(".")) {
    if (typeof node !== "object") return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

export function t(key: MessageKey, named?: Record<string, unknown>): string {
  const message = lookup(current, key) ?? lookup(DEFAULT_LOCALE, key) ?? key;
  return message.replace(/\{(\w+)\}/g, (_, name: string) =>
    String(named?.[name] ?? ""),
  );
}

export function n(value: number): string {
  return new Intl.NumberFormat(current).format(value);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTranslation(): {
  t: typeof t;
  n: typeof n;
  locale: Locale;
} {
  const locale = useSyncExternalStore(subscribe, currentLocale);
  return { t, n, locale };
}
