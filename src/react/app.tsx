import {
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { readClipboard } from "../input/clipboard";
import { type Command, globalCommandFor } from "../ui/shortcuts";
import { EditorProvider, useEditorState } from "./editor-context";
import { EditorHeader } from "./editor-header";
import { EditorMessages } from "./editor-messages";
import { createEditorStore, type EditorStore } from "./editor-store";
import { EditorWorkspace } from "./editor-workspace";
import { errorKey, useTranslation } from "./i18n";
import { ImageInput } from "./image-input";
import { LeaveConfirmDialog } from "./leave-confirm-dialog";
import "./app.css";

function runCommand(editor: EditorStore, command: Command): void {
  switch (command) {
    case "solid":
    case "spray":
      editor.update({ tool: "blur", applicator: command });
      break;
    case "eraser":
      editor.update({ tool: "eraser" });
      break;
    case "smaller":
      editor.resizeBrush(0.8);
      break;
    case "larger":
      editor.resizeBrush(1.25);
      break;
    case "undo":
      editor.undo();
      break;
    case "redo":
      editor.redo();
      break;
    case "zoomIn":
      editor.zoomIn();
      break;
    case "zoomOut":
      editor.zoomOut();
      break;
    case "fit":
      editor.fitToScreen();
      break;
    case "actual":
      editor.actualSize();
      break;
  }
}

function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

function Layout({ editor }: { editor: EditorStore }) {
  const { t, locale } = useTranslation();
  const { hasImage, loading, error, notice, canUndo } = useEditorState();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [leaveFrom, setLeaveFrom] = useState<HTMLAnchorElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tipsOff, setTipsOff] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const opening = useRef(0);
  const errorText = error ? t(errorKey(error)) : "";

  // Escape closes a tooltip that is showing; moving the pointer or the focus brings tooltips back (WCAG 1.4.13).
  // The page-level header is rendered outside the layout, so the switch lives on the body.
  useEffect(() => {
    document.body.classList.toggle("tips-off", tipsOff);
  }, [tipsOff]);

  // Runs after the render that follows an open, once the image's controls are in the page.
  useEffect(() => {
    if (!revealed) return;
    root.current?.scrollIntoView({ block: "start" });
    // Opening swaps the home's controls for the editor's, which drops focus on the body.
    if (!root.current?.contains(document.activeElement))
      root.current
        ?.querySelector<HTMLElement>('[role="application"]')
        ?.focus({ preventScroll: true });
  }, [revealed]);

  const reveal = useCallback(() => setRevealed((count) => count + 1), []);

  const openFile = useCallback(
    async (file: File) => {
      const op = ++opening.current;
      await editor.open(file, file.name);
      if (op === opening.current) reveal();
    },
    [editor, reveal],
  );

  const openUrl = useCallback(
    async (url: URL) => {
      const op = ++opening.current;
      reveal();
      await editor.openUrl(url);
      if (op === opening.current) reveal();
    },
    [editor, reveal],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      const input = readClipboard(event.clipboardData);
      if (!input) return;
      const typing =
        event.target instanceof HTMLInputElement &&
        event.target.type !== "range";
      // A link pasted into the URL field stays there until the user presses Load.
      if (typing && input.kind === "url") return;
      event.preventDefault();
      if (input.kind === "file") void openFile(input.file);
      else void openUrl(input.url);
    };

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTipsOff(true);
      const command = globalCommandFor(event);
      if (!command) return;
      event.preventDefault();
      runCommand(editor, command);
    };

    const showTips = () => setTipsOff(false);

    let dragDepth = 0;

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepth++;
      setDragging(true);
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDragging(false);
    };

    const onDragOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      setDragging(false);
      const file = Array.from(event.dataTransfer?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (file) void openFile(file);
      else {
        editor.update({ error: "file_not_image" });
        reveal();
      }
    };

    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeydown);
    window.addEventListener("pointermove", showTips);
    window.addEventListener("focusin", showTips);
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    void editor.start().then((renderer) => setCanvas(renderer?.canvas ?? null));

    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKeydown);
      window.removeEventListener("pointermove", showTips);
      window.removeEventListener("focusin", showTips);
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
      editor.stop();
    };
  }, [editor, openFile, openUrl, reveal]);

  const onInvalid = (code: string) => editor.update({ error: code });

  function onLogoClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!hasImage || !canUndo) return;
    event.preventDefault();
    setLeaveFrom(event.currentTarget);
  }

  function stayEditing() {
    const logo = leaveFrom;
    flushSync(() => setLeaveFrom(null));
    logo?.focus();
  }
  const header = <EditorHeader onLogoClick={onLogoClick} />;
  const topbar = document.getElementById("topbar");

  return (
    <div
      ref={root}
      className={`layout editor-app${hasImage ? " editing" : ""}`}
      lang={locale}
    >
      {/* On the page the header sits above the hero, outside the app's column; with an image open it joins the editor. */}
      {hasImage || !topbar ? header : createPortal(header, topbar)}

      {!hasImage && (
        <ImageInput
          loading={loading}
          onFile={openFile}
          onUrl={openUrl}
          onInvalid={onInvalid}
        />
      )}

      {!(hasImage && canvas) && (
        <EditorMessages error={errorText} notice={notice} />
      )}

      {hasImage && canvas && (
        <EditorWorkspace
          canvas={canvas}
          onCommand={(command) => runCommand(editor, command)}
          messages={<EditorMessages error={errorText} notice={notice} />}
          input={
            <ImageInput
              compact
              loading={loading}
              onFile={openFile}
              onUrl={openUrl}
              onInvalid={onInvalid}
            />
          }
        />
      )}

      {leaveFrom && (
        <LeaveConfirmDialog
          onStay={stayEditing}
          onLeave={() => window.location.assign("/")}
        />
      )}

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          {t("app.dropOverlay")}
        </div>
      )}
    </div>
  );
}

export function App({ proxyUrl }: { proxyUrl: string }) {
  const [editor] = useState(() => createEditorStore(proxyUrl));

  return (
    <EditorProvider store={editor}>
      <Layout editor={editor} />
    </EditorProvider>
  );
}
