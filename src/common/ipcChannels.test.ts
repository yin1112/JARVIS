import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IPC_INVOKE_CHANNELS } from "./ipcChannels";

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const channels = (text: string, expression: RegExp) => [...text.matchAll(expression)].map((match) => match[1]!).sort();

describe("IPC invoke channel contract", () => {
  it("keeps main registrations and preload calls within the shared channel catalog", () => {
    const main = [
      "src/main/index.ts",
      "src/main/canvas.ts",
      "src/main/mcp/ipc.ts",
      "src/main/externalAgents/ipc.ts",
    ].flatMap((path) => channels(source(path), /ipc\.handle\(\s*["']([^"']+)["']/g));
    const preload = channels(source("src/preload/index.ts"), /invoke\(\s*["']([^"']+)["']/g);
    const catalog = new Set<string>(IPC_INVOKE_CHANNELS);

    expect(main.every((channel) => catalog.has(channel))).toBe(true);
    expect(preload.every((channel) => catalog.has(channel))).toBe(true);
    expect([...new Set(preload)].sort()).toEqual([...new Set(main)].sort());
  });
});
