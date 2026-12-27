import {
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
  useEffect,
  useRef,
} from "react";
import { useTranslation } from "./i18n";
import "./leave-confirm-dialog.css";

export function LeaveConfirmDialog({
  onStay,
  onLeave,
}: {
  onStay: () => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const stayButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    stayButton.current?.focus();
  }, []);

  function onCancel(event: SyntheticEvent) {
    event.preventDefault();
    onStay();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onStay();
      return;
    }
    if (event.key !== "Tab" || !dialog.current) return;
    const focusable = dialog.current.querySelectorAll<HTMLElement>("button");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onBackdrop(event: MouseEvent) {
    if (event.target === dialog.current) onStay();
  }

  return (
    <dialog
      ref={dialog}
      className="leave"
      aria-modal="true"
      aria-labelledby="leave-title"
      aria-describedby="leave-description"
      onCancel={onCancel}
      onKeyDown={onKeydown}
      onClick={onBackdrop}
    >
      <h2 id="leave-title">{t("leave.title")}</h2>
      <p id="leave-description">{t("leave.description")}</p>
      <div className="actions">
        <button
          ref={stayButton}
          type="button"
          className="primary stay"
          onClick={onStay}
        >
          {t("leave.stay")}
        </button>
        <button type="button" className="discard" onClick={onLeave}>
          {t("leave.discard")}
        </button>
      </div>
    </dialog>
  );
}
