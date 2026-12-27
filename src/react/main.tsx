import { createRoot } from "react-dom/client";
import { resolveLocale } from "../i18n/locales";
import { App } from "./app";
import { savedLocale, setLocale } from "./i18n";
import "../ui/style.css";
import "../ui/landing.css";

await setLocale(resolveLocale(savedLocale(), navigator.languages));
const mount = document.getElementById("app");
if (mount)
  createRoot(mount).render(
    <App proxyUrl={import.meta.env.VITE_PROXY_URL || "/api/image"} />,
  );
