import { type ExportFormat, exportFormats } from "../export/encode";
import { download, format as formatIcon } from "../ui/icons";
import { AppIcon } from "./app-icon";
import { useTranslation } from "./i18n";
import "./export-controls.css";

const formatIds = Object.keys(exportFormats) as ExportFormat[];

interface ExportControlsProps {
  format: ExportFormat;
  onFormat: (format: ExportFormat) => void;
  onDownload: () => void;
}

export function ExportControls({
  format,
  onFormat,
  onDownload,
}: ExportControlsProps) {
  const { t } = useTranslation();

  return (
    <section className="export export-controls" aria-labelledby="export-legend">
      <h2 id="export-legend" className="visually-hidden">
        {t("export.legend")}
      </h2>
      <div className="format">
        <AppIcon icon={formatIcon} className="format-icon" />
        <label htmlFor="export-format">{t("export.format")}</label>
        <select
          id="export-format"
          value={format}
          onChange={(event) => onFormat(event.target.value as ExportFormat)}
        >
          {formatIds.map((id) => (
            <option key={id} value={id}>
              {exportFormats[id].label}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className="primary download" onClick={onDownload}>
        <AppIcon icon={download} />
        {t("export.download")}
      </button>
      <p className="hint">{t("export.hint")}</p>
    </section>
  );
}
