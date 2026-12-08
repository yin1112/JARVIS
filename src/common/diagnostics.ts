export type DiagnosticLevel = "debug" | "info" | "warn" | "error" | "fatal";

export interface RendererDiagnosticReport {
  event: "window.error" | "window.unhandledrejection" | "react.error";
  message: string;
  stack?: string;
  source?: string;
  line?: number;
  column?: number;
  route?: string;
}

const SENSITIVE_KEY = /(?:^|[-_])(api[-_]?key|authorization|cookie|credential|password|passphrase|private[-_]?key|proxy[-_]?authorization|refresh[-_]?token|secret|token)(?:$|[-_])/i;
const SENSITIVE_QUERY = /([?&](?:access_token|api_key|apikey|authorization|password|secret|token)=)[^&#\s]*/gi;
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi;
const OPENAI_KEY = /\bsk-(?:proj-)?[A-Za-z0-9_-]{12,}\b/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const PRIVATE_KEY = /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g;

export function redactDiagnosticText(value: string, maxLength = 4_000): string {
  const redacted = value
    .replace(PRIVATE_KEY, "[REDACTED_PRIVATE_KEY]")
    .replace(BEARER, "$1[REDACTED]")
    .replace(OPENAI_KEY, "[REDACTED_API_KEY]")
    .replace(JWT, "[REDACTED_JWT]")
    .replace(SENSITIVE_QUERY, "$1[REDACTED]");
  return redacted.length <= maxLength ? redacted : `${redacted.slice(0, maxLength)}...[truncated]`;
}

export function sanitizeDiagnosticValue(
  value: unknown,
  options: { maxDepth?: number; maxArrayLength?: number; maxObjectKeys?: number; maxTextLength?: number } = {},
  seen = new WeakSet<object>(),
  depth = 0,
): unknown {
  const maxDepth = options.maxDepth ?? 5;
  const maxArrayLength = options.maxArrayLength ?? 30;
  const maxObjectKeys = options.maxObjectKeys ?? 40;
  const maxTextLength = options.maxTextLength ?? 2_000;
  if (typeof value === "string") return redactDiagnosticText(value, maxTextLength);
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return String(value);
  if (typeof value !== "object") return String(value);
  if (depth >= maxDepth) return "[TRUNCATED_DEPTH]";
  if (seen.has(value)) return "[CIRCULAR]";
  seen.add(value);
  if (Array.isArray(value)) {
    const head = value.slice(0, maxArrayLength).map((item) => sanitizeDiagnosticValue(item, options, seen, depth + 1));
    return value.length > maxArrayLength ? [...head, { omitted: value.length - maxArrayLength }] : head;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  const result: Record<string, unknown> = {};
  for (const [key, child] of entries.slice(0, maxObjectKeys)) {
    result[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : sanitizeDiagnosticValue(child, options, seen, depth + 1);
  }
  if (entries.length > maxObjectKeys) result.__omittedKeys = entries.length - maxObjectKeys;
  return result;
}

export function normalizeRendererDiagnosticReport(value: unknown): RendererDiagnosticReport | undefined {
  if (!value || typeof value !== "object") return undefined;
  const input = value as Record<string, unknown>;
  if (input.event !== "window.error" && input.event !== "window.unhandledrejection" && input.event !== "react.error") return undefined;
  if (typeof input.message !== "string" || !input.message.trim()) return undefined;
  const text = (key: string, max: number) => typeof input[key] === "string" ? redactDiagnosticText(input[key] as string, max) : undefined;
  const finite = (key: string) => typeof input[key] === "number" && Number.isFinite(input[key]) ? Math.max(0, Math.floor(input[key] as number)) : undefined;
  return {
    event: input.event,
    message: redactDiagnosticText(input.message, 2_000),
    ...(text("stack", 8_000) ? { stack: text("stack", 8_000) } : {}),
    ...(text("source", 1_000) ? { source: text("source", 1_000) } : {}),
    ...(finite("line") !== undefined ? { line: finite("line") } : {}),
    ...(finite("column") !== undefined ? { column: finite("column") } : {}),
    ...(text("route", 1_000) ? { route: text("route", 1_000) } : {}),
  };
}
