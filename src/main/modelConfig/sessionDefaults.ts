import type { Store } from "../store/store";
import { ModelRegistry } from "./registry";
import { loadScopedModelSettings, resolveSelectedModel, type LoadedScopedModelSettings } from "./scopes";
import type { ThinkingLevel } from "./thinkingLevels";
import type { ModelRef } from "./types";

export interface SessionModelDefaults {
  model?: ModelRef;
  thinkingLevel: ThinkingLevel;
}

export function resolveSessionModelDefaults(
  registry: ModelRegistry,
  scoped: LoadedScopedModelSettings,
): SessionModelDefaults {
  const selected = resolveSelectedModel({ registry, scoped });
  const model = selected.ref.providerId && selected.ref.modelId ? selected.ref : undefined;
  return {
    ...(model ? { model } : {}),
    thinkingLevel: scoped.settings.defaults?.thinkingLevel ?? "off",
  };
}

export async function loadSessionModelDefaults(input: {
  homeDir: string;
  projectRoot?: string;
}): Promise<SessionModelDefaults> {
  const registry = await ModelRegistry.load({ homeDir: input.homeDir });
  const scoped = loadScopedModelSettings(input);
  return resolveSessionModelDefaults(registry, scoped);
}

/**
 * One-time compatibility pinning for sessions created before defaults were
 * persisted on their nodes. Existing explicit node choices always win.
 */
export async function pinExistingSessionModelDefaults(store: Store, homeDir: string): Promise<void> {
  const registry = await ModelRegistry.load({ homeDir });
  for (const project of store.listProjects()) {
    const scoped = loadScopedModelSettings({ homeDir, projectRoot: project.sourceRoots[0] });
    const projectDefaults = resolveSessionModelDefaults(registry, scoped);
    for (const session of store.listSessions(project.id)) {
      const nodes = store.listNodes(session.id);
      const root = nodes.find((node) => !node.parentId) ?? nodes[0];
      const sessionModel = root?.model ?? projectDefaults.model;
      const sessionThinkingLevel = root?.thinkingLevel ?? projectDefaults.thinkingLevel;
      for (const node of nodes) {
        const patch = {
          ...(!node.model && sessionModel ? { model: sessionModel } : {}),
          ...(!node.thinkingLevel ? { thinkingLevel: sessionThinkingLevel } : {}),
        };
        if (Object.keys(patch).length > 0) store.updateNode(node.id, patch);
      }
    }
  }
}
