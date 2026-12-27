import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { resolveLocale } from "../i18n/locales";
import { BlurEditor, type BlurEditorHeaderSlot } from "./blur-editor";
import { EditorHeader } from "./editor-header";
import { savedLocale, setLocale } from "./i18n";
import "./landing.css";

// On the page the header sits above the hero, outside the editor's column; with an image open it joins the editor.
function SiteHeader({ hasImage, onLogoClick }: BlurEditorHeaderSlot) {
  const header = <EditorHeader onLogoClick={onLogoClick} />;
  const topbar = document.getElementById("topbar");
  return hasImage || !topbar ? header : createPortal(header, topbar);
}

await setLocale(resolveLocale(savedLocale(), navigator.languages));
const mount = document.getElementById("app");
if (mount) {
  // The system-theme listener lives in the header, so it has to exist by the load event.
  flushSync(() => {
    createRoot(mount).render(
      <BlurEditor
        proxyUrl={import.meta.env.VITE_PROXY_URL || "/api/image"}
        header={(slot) => <SiteHeader {...slot} />}
      />,
    );
  });
}
