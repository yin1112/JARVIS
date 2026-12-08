import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { I18nProvider } from "./i18n/I18nProvider";
import { ToastProvider } from "./ui/ToastProvider";
import { AppErrorBoundary } from "./ui/AppErrorBoundary";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import "@xyflow/react/dist/style.css";
import "katex/dist/katex.min.css";
import "streamdown/styles.css";
import "./tokens.css";
import "./tailwind.css";
import "./shell.css";
import "./message/message.css";
import "./canvas/canvas.css";
import "./workbench/files/files.css";

window.addEventListener("error", (event) => {
  window.api?.lifecycle.reportError({
    event: "window.error",
    message: event.message || "Renderer error",
    ...(event.error?.stack ? { stack: String(event.error.stack) } : {}),
    ...(event.filename ? { source: event.filename } : {}),
    line: event.lineno,
    column: event.colno,
    route: window.location.hash || window.location.pathname,
  });
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  window.api?.lifecycle.reportError({
    event: "window.unhandledrejection",
    message: reason instanceof Error ? reason.message : String(reason),
    ...(reason instanceof Error && reason.stack ? { stack: reason.stack } : {}),
    route: window.location.hash || window.location.pathname,
  });
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <I18nProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
      </I18nProvider>
    </AppErrorBoundary>
  </StrictMode>,
);

requestAnimationFrame(() => window.api?.lifecycle.ready());
