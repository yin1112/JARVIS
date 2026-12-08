import { app } from "electron";
import { createDiagnosticLogger, type DiagnosticLogger } from "./logger";

let logger: DiagnosticLogger | undefined;

export function diagnostics(): DiagnosticLogger {
  if (!logger) logger = createDiagnosticLogger({ directory: app.getPath("logs") });
  return logger;
}

export function observePromise<T>(promise: Promise<T>, event: string, context?: Record<string, unknown>): void {
  void promise.catch((error) => diagnostics().error(event, error, context));
}

export function installProcessDiagnostics(): void {
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    diagnostics().fatal("process.uncaught_exception", error, { origin });
  });
  process.on("unhandledRejection", (reason) => {
    diagnostics().error("process.unhandled_rejection", reason);
  });
  app.on("child-process-gone", (_event, details) => {
    diagnostics().error("electron.child_process_gone", undefined, {
      type: details.type,
      reason: details.reason,
      exitCode: details.exitCode,
      name: details.name,
      serviceName: details.serviceName,
    });
  });
}
