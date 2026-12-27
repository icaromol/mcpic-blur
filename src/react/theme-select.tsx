import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { themeDark, themeLight } from "../ui/icons";
import { systemDark, type Theme, themes } from "../ui/theme-core";
import { AppIcon } from "./app-icon";
import { useTranslation } from "./i18n";
import { applyTheme, chooseTheme, currentTheme, useTheme } from "./theme";
import "./theme-select.css";

export function ThemeSelect() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const media = systemDark();
    const followSystem = () => {
      if (currentTheme() === "system") applyTheme();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    media.addEventListener("change", followSystem);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      media.removeEventListener("change", followSystem);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  function show(index: number) {
    flushSync(() => setOpen(true));
    items.current[(index + themes.length) % themes.length]?.focus();
  }

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function choose(chosen: Theme) {
    chooseTheme(chosen);
    close();
  }

  function onButtonClick() {
    if (open) setOpen(false);
    else show(themes.indexOf(theme));
  }

  function onButtonKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") show(themes.indexOf(theme));
    else if (event.key === "ArrowUp") show(-1);
    else return;
    event.preventDefault();
  }

  function onMenuKeydown(event: KeyboardEvent) {
    const current = items.current.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    if (event.key === "ArrowDown") show(current + 1);
    else if (event.key === "ArrowUp") show(current - 1);
    else if (event.key === "Home") show(0);
    else if (event.key === "End") show(-1);
    else if (event.key === "Escape") close();
    else if (event.key === "Tab") setOpen(false);
    else return;
    if (event.key !== "Tab") event.preventDefault();
  }

  return (
    <div ref={root} className="theme theme-select">
      <button
        id="theme-button"
        ref={button}
        type="button"
        className="trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="theme-menu"
        aria-label={t("theme.label")}
        data-tip={t("theme.label")}
        data-tip-below
        onClick={onButtonClick}
        onKeyDown={onButtonKeydown}
      >
        <AppIcon icon={themeLight} className="sun" />
        <AppIcon icon={themeDark} className="moon" />
      </button>
      <div
        id="theme-menu"
        className="menu"
        role="menu"
        aria-labelledby="theme-button"
        style={open ? undefined : { display: "none" }}
        onKeyDown={onMenuKeydown}
      >
        {themes.map((option, index) => (
          <button
            key={option}
            ref={(element) => {
              items.current[index] = element;
            }}
            type="button"
            role="menuitemradio"
            tabIndex={-1}
            aria-checked={theme === option}
            onClick={() => choose(option)}
          >
            {t(`theme.${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
