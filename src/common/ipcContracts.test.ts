import { describe, expect, it } from "vitest";
import { Check } from "typebox/value";
import { IPC_RUNTIME_CONTRACTS } from "./ipcContracts";

describe("IPC runtime contracts", () => {
  it("accepts public project DTOs and rejects storage-only legacy model selections", () => {
    const contract = IPC_RUNTIME_CONTRACTS["project:list"]!;
    const project = { id: "p1", name: "Project", createdAt: 1, updatedAt: 1, pinned: false, order: 0, sourceRoots: [] };
    expect(Check(contract.result, [project])).toBe(true);
    expect(Check(contract.result, [{ ...project, defaultModel: "legacy-model" }])).toBe(false);
  });

  it("validates request tuples rather than trusting TypeScript annotations", () => {
    const contract = IPC_RUNTIME_CONTRACTS["session:create"]!;
    expect(Check(contract.args, [{ projectId: "p1", title: "Session" }])).toBe(true);
    expect(Check(contract.args, [{ projectId: 42 }])).toBe(false);
  });

  it("allows omitted optional arguments without accepting malformed payloads", () => {
    const projectCreate = IPC_RUNTIME_CONTRACTS["project:create"]!;
    const memoryList = IPC_RUNTIME_CONTRACTS["memory:list"]!;
    expect(Check(projectCreate.args, [undefined])).toBe(true);
    expect(Check(memoryList.args, [undefined])).toBe(true);
    expect(Check(memoryList.args, [{ includeArchived: "yes" }])).toBe(false);
  });
});
