import type { DownscaleNotice } from "./editor-store";
import { useTranslation } from "./i18n";
import "./editor-messages.css";

export function EditorMessages({
  error,
  notice,
}: {
  error: string;
  notice: DownscaleNotice | null;
}) {
  const { t, n } = useTranslation();
  if (!error && !notice) return null;
  return (
    <div className="messages editor-messages">
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="message notice">
          {t("notice.downscaled", {
            width: n(notice.original.width),
            height: n(notice.original.height),
            max: n(notice.max),
            scaledWidth: n(notice.scaled.width),
            scaledHeight: n(notice.scaled.height),
          })}
        </p>
      )}
    </div>
  );
}
