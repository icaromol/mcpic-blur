import {
  zoomFit,
  zoomIn as zoomInIcon,
  zoomOut as zoomOutIcon,
} from "../ui/icons";
import { AppIcon } from "./app-icon";
import { useEditorState, useEditorStore } from "./editor-context";
import { useTranslation } from "./i18n";
import "./zoom-controls.css";

export function ZoomControls() {
  const { t, n } = useTranslation();
  const editor = useEditorStore();
  const { zoomPercent, canZoomIn, canZoomOut } = useEditorState();

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't take the inline layout the bar needs.
    <div
      className="zoom zoom-controls"
      role="group"
      aria-label={t("zoom.label")}
    >
      <div className="zoom-stepper">
        <button
          type="button"
          className="icon-button"
          disabled={!canZoomOut}
          aria-label={t("zoom.out")}
          onClick={editor.zoomOut}
        >
          <AppIcon icon={zoomOutIcon} />
        </button>
        <output id="zoom-percent" className="percent">
          {t("zoom.percent", { value: n(zoomPercent) })}
        </output>
        <button
          type="button"
          className="icon-button"
          disabled={!canZoomIn}
          aria-label={t("zoom.in")}
          onClick={editor.zoomIn}
        >
          <AppIcon icon={zoomInIcon} />
        </button>
      </div>
      <button
        type="button"
        className="preset"
        aria-label={t("zoom.fitLabel")}
        aria-keyshortcuts="0"
        onClick={editor.fitToScreen}
      >
        <AppIcon icon={zoomFit} />
        {t("zoom.fit")}
      </button>
      <button
        type="button"
        className="preset"
        aria-label={t("zoom.actualLabel")}
        aria-keyshortcuts="1"
        onClick={editor.actualSize}
      >
        {t("zoom.actual")}
      </button>
    </div>
  );
}
