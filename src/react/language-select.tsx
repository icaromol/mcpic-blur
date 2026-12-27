import { type ChangeEvent, useEffect, useRef } from "react";
import { isLocale, localeIds, SUPPORTED_LOCALES } from "../i18n/locales";
import { chooseLocale, currentLocale, useTranslation } from "./i18n";
import "./language-select.css";

export function LanguageSelect() {
  const { t, locale } = useTranslation();
  const select = useRef<HTMLSelectElement>(null);

  // The select is not controlled: a choice that doesn't apply must leave it on the old
  // value without waiting for a render.
  useEffect(() => {
    if (select.current) select.current.value = locale;
  }, [locale]);

  async function onChange(event: ChangeEvent<HTMLSelectElement>) {
    const element = event.target;
    const chosen = element.value;
    if (!isLocale(chosen)) return;
    // Only the latest choice may put the select back; an overtaken one leaves the newer choice alone.
    if (!(await chooseLocale(chosen)) && element.value === chosen)
      element.value = currentLocale();
  }

  return (
    <div
      className="language language-select"
      data-tip-below
      data-tip={t("language.label")}
    >
      <label className="visually-hidden" htmlFor="language">
        {t("language.label")}
      </label>
      <select
        id="language"
        ref={select}
        defaultValue={locale}
        onChange={onChange}
      >
        {localeIds.map((id) => (
          <option key={id} value={id} lang={id} title={SUPPORTED_LOCALES[id]}>
            {id.toUpperCase()}
          </option>
        ))}
      </select>
    </div>
  );
}
