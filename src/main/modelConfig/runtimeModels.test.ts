import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ModelRegistry } from "./registry";
import { applyChatCompletionsToolCompatibility, createRuntimeModelsFromRegistry } from "./runtimeModels";
import type { NetworkRuntime } from "../networkProxy";

const directNetwork: NetworkRuntime = {
  resolveRoute: async () => "DIRECT",
  proxyEnvironmentFor: async () => ({}),
  fixedSystemProxyEnvironment: () => ({}),
};

const tempDirs: string[] = [];

function writeModelsJson(home: string, value: unknown) {
  const dir = join(home, ".Jarvis", "agent");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "models.json"), JSON.stringify(value, null, 2));
}

describe("Chat Completions tool compatibility", () => {
  it("forces reasoning_effort=none for gpt-5.6-sol requests that expose function tools", () => {
    const payload = {
      model: "gpt-5.6-sol",
      reasoning_effort: "high",
      tools: [{ type: "function", function: { name: "read" } }],
    };

    expect(applyChatCompletionsToolCompatibility(payload, { id: "gpt-5.6-sol" })).toEqual({
      ...payload,
      reasoning_effort: "none",
    });
    expect(payload.reasoning_effort).toBe("high");
  });

  it("leaves tool-free and other model payloads unchanged", () => {
    const toolFree = { reasoning_effort: "high" };
    const otherModel = { reasoning_effort: "high", tools: [{ type: "function" }] };

    expect(applyChatCompletionsToolCompatibility(toolFree, { id: "gpt-5.6-sol" })).toBe(toolFree);
    expect(applyChatCompletionsToolCompatibility(otherModel, { id: "gpt-5.5" })).toBe(otherModel);
  });
});

describe("runtime model construction", () => {
  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  it("creates Pi runtime providers from registry models and resolved file auth", async () => {
    const home = await mkdtemp(join(tmpdir(), "Jarvis-home-"));
    tempDirs.push(home);
    writeModelsJson(home, {
      providers: {
        local: {
          baseUrl: "http://localhost:11434/v1",
          apiKey: "local-key",
          models: {
            llama: { api: "openai-completions", name: "Llama", contextWindow: 8192, maxTokens: 2048 },
          },
        },
      },
    });
    const registry = await ModelRegistry.load({ homeDir: home });

    const models = await createRuntimeModelsFromRegistry(registry, directNetwork);
    const model = models.getModel("local", "llama");
    const auth = await models.getAuth("local");

    expect(model).toMatchObject({
      id: "llama",
      provider: "local",
      api: "openai-completions",
      baseUrl: "http://localhost:11434/v1",
    });
    expect(auth?.auth.apiKey).toBe("local-key");
  });
});
