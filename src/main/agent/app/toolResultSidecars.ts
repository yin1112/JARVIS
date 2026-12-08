import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ToolResultMessage } from "@earendil-works/pi-ai";
import type { PersistedToolResultRequest } from "../core/toolResultBudget";

export const TOOL_RESULTS_SUBDIR = "tool-results";

export function toolResultSidecarDir(userDataDir: string, sessionId: string): string {
  return join(userDataDir, "sessions", safePathSegment(sessionId), TOOL_RESULTS_SUBDIR);
}

export function toolResultSidecarPath(userDataDir: string, sessionId: string, toolCallId: string, extension: ".txt" | ".json" = ".txt"): string {
  return join(toolResultSidecarDir(userDataDir, sessionId), `${safePathSegment(toolCallId)}${extension}`);
}

export function toolResultSidecarPathForMessage(userDataDir: string, sessionId: string, message: ToolResultMessage): string {
  const extension = message.content.length === 1 && message.content[0]?.type === "text" ? ".txt" : ".json";
  return toolResultSidecarPath(userDataDir, sessionId, message.toolCallId, extension);
}

export function persistToolResultSidecars(requests: PersistedToolResultRequest[]): void {
  for (const request of requests) tryPersistToolResultSidecar(request);
}

/** Persist one sidecar and report whether the replacement is safe to expose. */
export function tryPersistToolResultSidecar(request: PersistedToolResultRequest): boolean {
  if (!request.path) return true;
  try {
    mkdirSync(dirname(request.path), { recursive: true });
    if (existsSync(request.path)) return true;
    writeFileSync(request.path, request.content, { encoding: "utf-8", flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return true;
    return false;
  }
}

function safePathSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "_") || "unknown";
}
