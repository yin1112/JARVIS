import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createArtifactService } from "./artifactService";

const root = join(process.cwd(), ".tmp-artifact-service-test");
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("artifact service", () => {
  it("registers generated files against the owning project root", () => {
    mkdirSync(root, { recursive: true });
    const file = join(root, "report.md");
    writeFileSync(file, "report");
    const register = vi.fn((input) => ({
      record: { ...input, id: "artifact_12345678", status: "available", version: "v1" },
      ref: { id: "artifact_12345678" },
    }));
    const service = createArtifactService({
      listProjects: () => [{ id: "project-1", sourceRoots: [root] }],
    } as any, { register, registerRecord: vi.fn() } as any);
    const node = { id: "node-1", projectId: "project-1", messages: [], metadataByMessage: new Map() } as any;

    const records = service.artifactRecordsFromMessage(node, { role: "assistant", content: [{ type: "text", text: `Created ${file}` }] } as any);

    expect(records).toHaveLength(1);
    expect(register).toHaveBeenCalledWith(expect.objectContaining({
      absolutePath: file,
      operation: "created",
      project: { projectId: "project-1", root: "project:0", path: "report.md" },
    }));
  });

  it("removes private artifact records from renderer-visible metadata", () => {
    const service = createArtifactService({} as any, undefined);
    expect(service.publicMetaOf({ fileArtifacts: [{ absolutePath: "/private/a" }], usage: { totalTokens: 4 } })).toEqual({ usage: { totalTokens: 4 } });
  });
});
