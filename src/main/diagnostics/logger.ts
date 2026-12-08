import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { redactDiagnosticText, sanitizeDiagnosticValue, type DiagnosticLevel } from "../../common/diagnostics";

export interface DiagnosticRecordInput {
  level: DiagnosticLevel;
  event: string;
  error?: unknown;
  context?: Record<string, unknown>;
  correlationId?: string;
}

export interface DiagnosticLogger {
  record(input: DiagnosticRecordInput): string;
  debug(event: string, context?: Record<string, unknown>): string;
  info(event: string, context?: Record<string, unknown>): string;
  warn(event: string, context?: Record<string, unknown>, error?: unknown): string;
  error(event: string, error?: unknown, context?: Record<string, unknown>): string;
  fatal(event: string, error?: unknown, context?: Record<string, unknown>): string;
  readonly filePath: string;
}

type SerializedError = {
  name: string;
  message: string;
  stack?: string;
  code?: string | number;
  status?: string | number;
  requestId?: string;
  cause?: SerializedError;
};

function scalar(source: Record<string, unknown>, keys: string[]): string | number | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" || typeof value === "number") return typeof value === "string" ? redactDiagnosticText(value, 300) : value;
  }
  return undefined;
}

export function serializeDiagnosticError(error: unknown, depth = 0, seen = new WeakSet<object>()): SerializedError | undefined {
  if (error == null) return undefined;
  if (depth >= 4) return { name: "Error", message: "[TRUNCATED_CAUSE]" };
  if (typeof error !== "object") return { name: "Error", message: redactDiagnosticText(String(error), 2_000) };
  if (seen.has(error)) return { name: "Error", message: "[CIRCULAR_CAUSE]" };
  seen.add(error);
  const input = error as Record<string, unknown>;
  const message = typeof input.message === "string" ? input.message : String(error);
  const cause = serializeDiagnosticError(input.cause, depth + 1, seen);
  const code = scalar(input, ["code", "errno"]);
  const status = scalar(input, ["status", "statusCode", "httpStatus"]);
  const requestId = scalar(input, ["requestId", "request_id", "xRequestId", "x-request-id"]);
  return {
    name: typeof input.name === "string" ? redactDiagnosticText(input.name, 120) : "Error",
    message: redactDiagnosticText(message, 2_000),
    ...(typeof input.stack === "string" ? { stack: redactDiagnosticText(input.stack, 8_000) } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(typeof requestId === "string" ? { requestId } : {}),
    ...(cause ? { cause } : {}),
  };
}

function rotate(filePath: string, maxFiles: number): void {
  if (maxFiles <= 1) {
    if (existsSync(filePath)) unlinkSync(filePath);
    return;
  }
  const oldest = `${filePath}.${maxFiles - 1}`;
  if (existsSync(oldest)) unlinkSync(oldest);
  for (let index = maxFiles - 2; index >= 1; index -= 1) {
    const source = `${filePath}.${index}`;
    if (existsSync(source)) renameSync(source, `${filePath}.${index + 1}`);
  }
  if (existsSync(filePath)) renameSync(filePath, `${filePath}.1`);
}

export function createDiagnosticLogger(options: {
  directory: string;
  fileName?: string;
  maxFileBytes?: number;
  maxFiles?: number;
  now?: () => number;
  id?: () => string;
}): DiagnosticLogger {
  mkdirSync(options.directory, { recursive: true });
  const filePath = join(options.directory, options.fileName ?? "jarvis-diagnostics.jsonl");
  const maxFileBytes = Math.max(16_384, options.maxFileBytes ?? 5 * 1024 * 1024);
  const maxFiles = Math.max(1, Math.min(20, options.maxFiles ?? 5));
  const now = options.now ?? Date.now;
  const id = options.id ?? randomUUID;
  let writing = false;

  const record = (input: DiagnosticRecordInput): string => {
    const correlationId = input.correlationId || id();
    if (writing) return correlationId;
    writing = true;
    try {
      const payload = {
        version: 1,
        timestamp: new Date(now()).toISOString(),
        level: input.level,
        event: redactDiagnosticText(input.event, 200),
        correlationId,
        process: { type: process.type ?? "node", pid: process.pid, platform: process.platform },
        ...(input.error !== undefined ? { error: serializeDiagnosticError(input.error) } : {}),
        ...(input.context ? { context: sanitizeDiagnosticValue(input.context) } : {}),
      };
      const line = `${JSON.stringify(payload)}\n`;
      if (existsSync(filePath) && statSync(filePath).size + Buffer.byteLength(line) > maxFileBytes) rotate(filePath, maxFiles);
      appendFileSync(filePath, line, "utf8");
    } catch {
      // Diagnostics must never recurse into itself or break the product path.
    } finally {
      writing = false;
    }
    return correlationId;
  };

  return {
    filePath,
    record,
    debug: (event, context) => record({ level: "debug", event, context }),
    info: (event, context) => record({ level: "info", event, context }),
    warn: (event, context, error) => record({ level: "warn", event, context, error }),
    error: (event, error, context) => record({ level: "error", event, error, context }),
    fatal: (event, error, context) => record({ level: "fatal", event, error, context }),
  };
}
