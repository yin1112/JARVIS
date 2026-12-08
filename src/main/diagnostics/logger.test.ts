import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createDiagnosticLogger, serializeDiagnosticError } from "./logger";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-diagnostics-"));
  dirs.push(dir);
  return dir;
}

describe("diagnostic logger", () => {
  it("writes structured JSONL with bounded, redacted errors and context", () => {
    const directory = tempDir();
    const logger = createDiagnosticLogger({ directory, now: () => 0, id: () => "diag-1" });
    const cause = Object.assign(new Error("Bearer super-secret"), { code: "ETIMEDOUT", request_id: "req-123" });
    const error = new Error("request failed", { cause });

    expect(logger.error("agent.llm.failed", error, { apiKey: "sk-proj-abcdefghijklmnopqrstuvwxyz", nodeId: "n1" })).toBe("diag-1");
    const record = JSON.parse(readFileSync(logger.filePath, "utf8").trim());

    expect(record).toMatchObject({ level: "error", event: "agent.llm.failed", correlationId: "diag-1", context: { apiKey: "[REDACTED]", nodeId: "n1" } });
    expect(record.error.cause).toMatchObject({ code: "ETIMEDOUT", requestId: "req-123" });
    expect(JSON.stringify(record)).not.toContain("super-secret");
    expect(JSON.stringify(record)).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });

  it("rotates bounded files without throwing into the product path", () => {
    const directory = tempDir();
    const logger = createDiagnosticLogger({ directory, maxFileBytes: 16_384, maxFiles: 3 });
    for (let index = 0; index < 30; index += 1) logger.error("large.event", new Error("x".repeat(1_200)), { index });

    const files = readdirSync(directory).filter((name) => name.startsWith("jarvis-diagnostics.jsonl"));
    expect(files.length).toBeGreaterThan(1);
    expect(files.length).toBeLessThanOrEqual(3);
  });

  it("serializes circular cause chains safely", () => {
    const error = new Error("outer") as Error & { cause?: unknown };
    error.cause = error;
    expect(serializeDiagnosticError(error)?.cause?.message).toBe("[CIRCULAR_CAUSE]");
  });
});
