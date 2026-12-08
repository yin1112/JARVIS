import type { Api, Model, ProviderAuth, ProviderEnv, ProviderStreams, StreamOptions, Transport } from "@earendil-works/pi-ai";
import type { ModelRegistry } from "./registry";
import { createJsonCredentialStore } from "./credentialStore";
import { isDirectProxyRoute, type NetworkRuntime } from "../networkProxy";

const CHAT_COMPLETIONS_TOOL_REASONING_NONE_MODELS = new Set(["gpt-5.6-sol"]);

export function applyChatCompletionsToolCompatibility(payload: unknown, model: Pick<Model<Api>, "id">): unknown {
  if (!CHAT_COMPLETIONS_TOOL_REASONING_NONE_MODELS.has(model.id.toLowerCase())) return payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const tools = (payload as { tools?: unknown }).tools;
  if (!Array.isArray(tools) || tools.length === 0) return payload;
  return { ...payload, reasoning_effort: "none" };
}

function withChatCompletionsToolCompatibility(options: StreamOptions | undefined): StreamOptions {
  const onPayload = options?.onPayload;
  return {
    ...options,
    onPayload: async (payload, model) => {
      const replaced = await onPayload?.(payload, model);
      return applyChatCompletionsToolCompatibility(replaced === undefined ? payload : replaced, model);
    },
  };
}

function wrapOpenAICompletionsStreams(streams: ProviderStreams, lazyStream: typeof import("@earendil-works/pi-ai").lazyStream): ProviderStreams {
  return {
    ...streams,
    stream: (model, context, options) => lazyStream(model, async () => streams.stream(model, context, withChatCompletionsToolCompatibility(options))),
    streamSimple: (model, context, options) => lazyStream(model, async () => streams.streamSimple(model, context, withChatCompletionsToolCompatibility(options))),
  };
}

async function apiStreams(api: Api, network: NetworkRuntime): Promise<ProviderStreams> {
  const { lazyApi, lazyStream } = await import("@earendil-works/pi-ai");
  switch (api) {
    case "anthropic-messages":
      return lazyApi(() => import("@earendil-works/pi-ai/api/anthropic-messages"));
    case "openai-completions":
      return wrapOpenAICompletionsStreams(lazyApi(() => import("@earendil-works/pi-ai/api/openai-completions")), lazyStream);
    case "openai-responses":
      return lazyApi(() => import("@earendil-works/pi-ai/api/openai-responses"));
    case "openai-codex-responses": {
      const streams = lazyApi(() => import("@earendil-works/pi-ai/api/openai-codex-responses"));
      return {
        stream: (model, context, options) => lazyStream(model, async () => streams.stream(model, context, await codexProxyOptions(model.baseUrl, options, network))),
        streamSimple: (model, context, options) => lazyStream(model, async () => streams.streamSimple(model, context, await codexProxyOptions(model.baseUrl, options, network))),
      };
    }
    case "azure-openai-responses":
      return lazyApi(() => import("@earendil-works/pi-ai/api/azure-openai-responses"));
    case "google-generative-ai":
      return lazyApi(() => import("@earendil-works/pi-ai/api/google-generative-ai"));
    case "google-vertex":
      return lazyApi(() => import("@earendil-works/pi-ai/api/google-vertex"));
    case "mistral-conversations":
      return lazyApi(() => import("@earendil-works/pi-ai/api/mistral-conversations"));
    case "bedrock-converse-stream": {
      const streams = lazyApi(() => import("@earendil-works/pi-ai/api/bedrock-converse-stream"));
      return {
        stream: (model, context, options) => lazyStream(model, async () => streams.stream(model, context, await bedrockProxyOptions(model.baseUrl, options, network))),
        streamSimple: (model, context, options) => lazyStream(model, async () => streams.streamSimple(model, context, await bedrockProxyOptions(model.baseUrl, options, network))),
      };
    }
    case "pi-messages":
      return lazyApi(() => import("@earendil-works/pi-ai/api/pi-messages"));
    default:
      throw new Error(`Unsupported model api: ${api}`);
  }
}

async function bedrockProxyOptions<T extends { env?: ProviderEnv }>(url: string, options: T | undefined, network: NetworkRuntime) {
  return { ...options, env: { ...(await network.proxyEnvironmentFor(url)), ...options?.env } };
}

export async function codexProxyOptions<T extends { transport?: Transport }>(baseUrl: string, options: T | undefined, network: NetworkRuntime) {
  const base = (baseUrl.trim() || "https://chatgpt.com/backend-api").replace(/\/+$/, "");
  const endpoint = base.endsWith("/codex/responses") ? base : `${base}${base.endsWith("/codex") ? "/responses" : "/codex/responses"}`;
  const route = await network.resolveRoute(endpoint);
  // The SDK's WebSocket opens its own Node connection. When proxied, keep streaming
  // over SSE so Chromium applies the same routing as OAuth and all other fetches.
  return isDirectProxyRoute(route) ? options : { ...options, transport: "sse" as const };
}

export function isSupportedRuntimeApi(api: Api) {
  return [
    "anthropic-messages",
    "openai-completions",
    "openai-responses",
    "openai-codex-responses",
    "azure-openai-responses",
    "google-generative-ai",
    "google-vertex",
    "mistral-conversations",
    "bedrock-converse-stream",
    "pi-messages",
  ].includes(api);
}

export async function createRuntimeModelsFromRegistry(registry: ModelRegistry, network: NetworkRuntime) {
  const { builtinProviders } = await import("@earendil-works/pi-ai/providers/all");
  const { createModels, createProvider } = await import("@earendil-works/pi-ai");
  const builtinAuth = new Map(builtinProviders().map((provider) => [provider.id, provider.auth]));
  const models = createModels({ credentials: createJsonCredentialStore(registry.getHomeDir()) });
  models.clearProviders();

  for (const provider of registry.listProviders()) {
    const apiEntries = await Promise.all(
      [...new Set(provider.models.filter((model) => isSupportedRuntimeApi(model.api)).map((model) => model.api))].map(async (api) => [api, await apiStreams(api, network)] as const),
    );
    const apiMap = Object.fromEntries(apiEntries) as Partial<Record<Api, ProviderStreams>>;
    const secret = registry.requireProviderSecret(provider.id);
    const explicitApiKey = secret.apiKey
      ? {
          name: `${provider.name} API key`,
          check: async () => ({ type: "api_key" as const, source: "models.json" }),
          resolve: async () => ({ auth: { apiKey: secret.apiKey, headers: secret.headers }, source: "models.json" }),
        }
      : undefined;
    const auth: ProviderAuth = {
      ...builtinAuth.get(provider.id),
      ...(explicitApiKey ? { apiKey: explicitApiKey } : {}),
    };
    if (!auth.apiKey && !auth.oauth) {
      auth.apiKey = {
        name: `${provider.name} API key`,
        check: async () => undefined,
        resolve: async () => undefined,
      };
    }
    models.setProvider(
      createProvider({
        id: provider.id,
        name: provider.name,
        baseUrl: provider.baseUrl,
        headers: secret.headers,
        auth,
        models: provider.models.filter((model) => isSupportedRuntimeApi(model.api)).map((model) => model.runtimeModel),
        api: apiMap,
      }),
    );
  }

  return models;
}
