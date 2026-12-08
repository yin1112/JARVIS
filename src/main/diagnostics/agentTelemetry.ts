import type { AgentHook, AgentTelemetryEvent } from "../agent/ports";
import type { DiagnosticLogger } from "./logger";

function selectedToolDetails(attributes: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  const details = attributes?.details;
  if (!details || typeof details !== "object") return undefined;
  const input = details as Record<string, unknown>;
  const keys = ["kind", "processState", "exitCode", "signal", "timedOut", "cancelled", "truncated", "error", "reason", "blocked"];
  const selected = Object.fromEntries(keys.flatMap((key) => key in input ? [[key, input[key]]] : []));
  return Object.keys(selected).length > 0 ? selected : undefined;
}

export function createDiagnosticsTelemetryHook(logger: DiagnosticLogger): AgentHook {
  return {
    name: "system-error-diagnostics",
    onTelemetry(event: AgentTelemetryEvent) {
      if (!("status" in event) || event.status !== "error") return;
      const base = { nodeId: event.nodeId, turnId: event.turnId };
      switch (event.type) {
        case "turn_end":
          logger.error("agent.turn.failed", event.error, { ...base, operation: event.operation, durationMs: event.durationMs });
          return;
        case "llm_end":
          logger.error("agent.llm.failed", event.attributes?.error, {
            ...base,
            requestId: event.requestId,
            providerId: event.providerId,
            modelId: event.modelId,
            durationMs: event.durationMs,
            ttftMs: event.ttftMs,
          });
          return;
        case "tool_end":
          logger.error("agent.tool.failed", event.attributes?.error, {
            ...base,
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            durationMs: event.durationMs,
            details: selectedToolDetails(event.attributes),
          });
          return;
        case "compaction_end":
          logger.error("agent.compaction.failed", event.attributes?.error, { ...base, compactionId: event.compactionId, durationMs: event.durationMs });
          return;
      }
    },
  };
}
