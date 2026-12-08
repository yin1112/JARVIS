import { describe, expect, it, vi } from "vitest";
import type { DiagnosticLogger } from "./logger";
import { createDiagnosticsTelemetryHook } from "./agentTelemetry";

function logger(): DiagnosticLogger {
  return {
    filePath: "test",
    record: vi.fn(() => "id"),
    debug: vi.fn(() => "id"),
    info: vi.fn(() => "id"),
    warn: vi.fn(() => "id"),
    error: vi.fn(() => "id"),
    fatal: vi.fn(() => "id"),
  };
}

describe("agent diagnostics telemetry", () => {
  it("records provider failures with correlation fields", () => {
    const target = logger();
    const hook = createDiagnosticsTelemetryHook(target);
    const providerError = Object.assign(new Error("rate limited"), { status: 429, requestId: "req-1" });

    hook.onTelemetry?.({
      type: "llm_end",
      nodeId: "n1",
      turnId: "t1",
      requestId: "r1",
      providerId: "openai",
      modelId: "model",
      status: "error",
      at: 2,
      attributes: { error: providerError },
    });

    expect(target.error).toHaveBeenCalledWith("agent.llm.failed", providerError, expect.objectContaining({ nodeId: "n1", turnId: "t1", requestId: "r1" }));
  });

  it("does not record successful telemetry as error logs", () => {
    const target = logger();
    const hook = createDiagnosticsTelemetryHook(target);
    hook.onTelemetry?.({ type: "turn_end", nodeId: "n1", turnId: "t1", operation: "send", status: "ok", at: 2 });
    expect(target.error).not.toHaveBeenCalled();
  });
});
