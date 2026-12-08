import type { Store } from "../../store/store";

/** No live turn survives a main-process restart, so persisted active colors are stale. */
export function reconcileInterruptedSessionState(store: Store): number {
  let recovered = 0;
  for (const project of store.listProjects()) {
    for (const session of store.listSessions(project.id)) {
      for (const node of store.listNodes(session.id)) {
        if (node.stateColor !== "running" && node.stateColor !== "awaiting_approval") continue;
        store.updateNode(node.id, { stateColor: "aborted" });
        store.deleteNodePlan?.(node.id);
        recovered += 1;
      }
    }
  }
  return recovered;
}
