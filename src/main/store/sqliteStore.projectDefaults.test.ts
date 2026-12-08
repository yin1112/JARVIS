import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteStore } from "./sqliteStore";

const tempDirs: string[] = [];

function openStore() {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-project-defaults-"));
  tempDirs.push(dir);
  return new SqliteStore(join(dir, "Jarvis.db"));
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("SqliteStore project model defaults", () => {
  it("persists and clears a project's independent model and reasoning defaults", () => {
    const store = openStore();
    const project = store.createProject({ name: "Project", sourceRoots: [] });

    store.updateProject(project.id, {
      name: project.name,
      sourceRoots: [],
      defaultModel: { providerId: "openai", modelId: "gpt-5.4" },
      defaultThinkingLevel: "high",
    });

    expect(store.listProjects()[0]).toMatchObject({
      defaultModel: { providerId: "openai", modelId: "gpt-5.4" },
      defaultThinkingLevel: "high",
    });

    store.updateProject(project.id, { name: project.name, sourceRoots: [] });
    expect(store.listProjects()[0]?.defaultModel).toBeUndefined();
    expect(store.listProjects()[0]?.defaultThinkingLevel).toBeUndefined();
    store.close();
  });
});
