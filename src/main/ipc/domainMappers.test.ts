import { describe, expect, it } from "vitest";
import type { MemoryRecord } from "../memory/types";
import type { Project, SessionRecord } from "../store/store";
import { toMemoryRecordDto, toProjectDto, toSessionDto } from "./domainMappers";

describe("IPC domain mappers", () => {
  it("normalizes project model references and copies public collections", () => {
    const sourceRoots = ["/project"];
    const project: Project = {
      id: "p1",
      name: "Project",
      createdAt: 1,
      updatedAt: 2,
      pinned: false,
      order: 0,
      sourceRoots,
      defaultModel: { providerId: "anthropic", modelId: "claude" },
    };

    const dto = toProjectDto(project);
    expect(dto.defaultModel).toEqual({ providerId: "anthropic", modelId: "claude" });
    expect(dto.sourceRoots).not.toBe(sourceRoots);
    expect(toProjectDto({ ...project, defaultModel: "legacy-model" }).defaultModel).toBeUndefined();
  });

  it("projects sessions without sharing nested UI state", () => {
    const session: SessionRecord = {
      id: "s1",
      projectId: "p1",
      title: "Session",
      titleState: "manual",
      createdAt: 1,
      updatedAt: 2,
      order: 0,
      archived: true,
      ui: { activeNodeId: "n1", mode: "canvas" },
    };

    const dto = toSessionDto(session);
    expect(dto).toMatchObject({ titleState: "manual", archived: true });
    expect(dto.ui).not.toBe(session.ui);
  });

  it("keeps public memory metadata and removes storage-only fields", () => {
    const record: MemoryRecord = {
      id: "m1",
      type: "user",
      scope: { kind: "user" },
      status: "active",
      confidence: 0.9,
      description: "Preference",
      content: "Use concise answers.",
      source: { trigger: "explicit" },
      createdAt: 1,
      updatedAt: 2,
      lastConfirmedAt: 3,
      dedupeKey: "private-dedupe-key",
      path: "/private/memory.md",
    };

    const dto = toMemoryRecordDto(record);
    expect(dto.lastConfirmedAt).toBe(3);
    expect(dto).not.toHaveProperty("dedupeKey");
    expect(dto).not.toHaveProperty("path");
  });
});
