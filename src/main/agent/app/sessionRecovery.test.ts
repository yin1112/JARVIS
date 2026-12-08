import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteStore } from "../../store/sqliteStore";
import { reconcileInterruptedSessionState } from "./sessionRecovery";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("reconcileInterruptedSessionState", () => {
  it("marks persisted active nodes aborted and clears stale plans", () => {
    const dir = mkdtempSync(join(tmpdir(), "Jarvis-session-recovery-"));
    dirs.push(dir);
    const store = new SqliteStore(join(dir, "Jarvis.db"));
    const project = store.createProject("Project");
    const session = store.createSession(project.id, "Session");
    const interrupted = store.createNode({ sessionId: session.id, title: "Interrupted" });
    const completed = store.createNode({ sessionId: session.id, title: "Completed" });
    store.updateNode(interrupted.id, { stateColor: "running" });
    store.updateNode(completed.id, { stateColor: "completed" });
    store.upsertNodePlan({
      planId: "plan-1",
      nodeId: interrupted.id,
      sessionId: session.id,
      turnId: "turn-1",
      revision: 1,
      status: "active",
      todos: [{ id: "work", content: "Work", status: "in_progress" }],
      updatedAt: 1,
    });

    expect(reconcileInterruptedSessionState(store)).toBe(1);
    expect(store.getNode(interrupted.id)?.stateColor).toBe("aborted");
    expect(store.getNodePlan(interrupted.id)).toBeUndefined();
    expect(store.getNode(completed.id)?.stateColor).toBe("completed");
    (store as any).db.close();
  });
});
