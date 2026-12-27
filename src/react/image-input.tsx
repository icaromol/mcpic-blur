import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { parseImageUrl } from "../input/url";
import { AppIcon } from "./app-icon";
import { useTranslation } from "./i18n";
import { info, link as linkIcon, load as loadIcon, openImage } from "./icons";
import "./image-input.css";

interface ImageInputProps {
  compact?: boolean;
  direct: boolean;
  loading: boolean;
  onFile: (file: File) => void;
  onUrl: (url: URL) => void;
  onInvalid: (code: string) => void;
}

export function ImageInput({
  compact = false,
  direct,
  loading,
  onFile,
  onUrl,
  onInvalid,
}: ImageInputProps) {
  const { t } = useTranslation();
  const linkNotice = t(direct ? "input.linkNoticeDirect" : "input.linkNotice");
  const picker = useRef<HTMLInputElement>(null);
  const infoRoot = useRef<HTMLDivElement>(null);
  const [link, setLink] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    const closeOnOutside = (event: Event) => {
      if (infoRoot.current?.contains(event.target as Node)) return;
      setInfoOpen(false);
      // WebKit keeps the button focused when you tap elsewhere, so :focus-within would hold the tip open.
      const active = document.activeElement as HTMLElement | null;
      if (active && infoRoot.current?.contains(active)) active.blur();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, []);

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (file) onFile(file);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const url = parseImageUrl(link);
    if (!url) {
      onInvalid("invalid_link");
      return;
    }
    onUrl(url);
    setLink("");
  }

  function onInfoKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") setInfoOpen(false);
  }

  const submitIcon = loading ? (
    <span className="spinner" />
  ) : (
    <AppIcon icon={loadIcon} />
  );

  return (
    <section
      className={`input image-input${compact ? " compact" : ""}`}
      aria-label={t("input.region")}
    >
      <button
        type="button"
        className="drop-zone"
        onClick={() => picker.current?.click()}
      >
        <span className="action">
          <AppIcon icon={openImage} />
          <span className="drop-title">
            {compact ? t("input.chooseAnother") : t("input.choose")}
          </span>
        </span>
        {!compact && <span className="drop-hint">{t("input.hint")}</span>}
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        className="visually-hidden"
        aria-label={t("input.fileLabel")}
        tabIndex={-1}
        onChange={onPick}
      />

      <form className="url-form" onSubmit={onSubmit}>
        <label className="visually-hidden" htmlFor="image-url">
          {t("input.urlLabel")}
        </label>
        <span className="url-field">
          <AppIcon icon={linkIcon} className="link-icon" />
          <input
            id="image-url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            type="url"
            inputMode="url"
            placeholder={t("input.urlPlaceholder")}
            autoComplete="off"
            disabled={loading}
            aria-describedby="image-url-notice"
          />
        </span>
        <button
          type="submit"
          disabled={loading || !link.trim()}
          aria-label={loading ? t("input.loading") : t("input.load")}
          data-tip={compact ? t("input.load") : undefined}
        >
          {submitIcon}
          {!compact && (loading ? t("input.loading") : t("input.load"))}
        </button>
      </form>
      {compact ? (
        <p id="image-url-notice" className="url-notice">
          {linkNotice}
        </p>
      ) : (
        <div ref={infoRoot} className={`info${infoOpen ? " open" : ""}`}>
          <button
            type="button"
            className="info-button"
            aria-label={t("input.info")}
            aria-expanded={infoOpen}
            aria-describedby="privacy-notes"
            onClick={() => setInfoOpen(!infoOpen)}
            onKeyDown={onInfoKeydown}
          >
            <AppIcon icon={info} />
          </button>
          <div id="privacy-notes" className="info-tip" role="tooltip">
            <p>{t("app.tagline")}</p>
            <p id="image-url-notice">{linkNotice}</p>
          </div>
        </div>
      )}
    </section>
  );
}
