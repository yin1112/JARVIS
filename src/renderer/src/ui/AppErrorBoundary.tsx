import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean; diagnosticId?: string };

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    window.api?.lifecycle.reportError({
      event: "react.error",
      message: error.message,
      stack: [error.stack, info.componentStack].filter(Boolean).join("\n"),
      route: window.location.hash || window.location.pathname,
    });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 32 }}>
        <section role="alert" style={{ maxWidth: 560 }}>
          <h1>JARVIS 遇到界面错误</h1>
          <p>错误诊断已记录。可以重新加载界面继续使用。</p>
          <button type="button" onClick={() => window.location.reload()}>重新加载</button>
        </section>
      </main>
    );
  }
}
