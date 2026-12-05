import { afterEach, describe, expect, it, vi } from "vitest";
import { codexProxyOptions } from "./modelConfig/runtimeModels";
import {
  createChromiumFetch, createNetworkRuntime, fixedWindowsProxyEnvironment,
} from "./networkProxy";

const mocks = vi.hoisted(() => ({ setGlobalProxyFromEnv: vi.fn() }));
vi.mock("node:http", () => ({ default: { setGlobalProxyFromEnv: mocks.setGlobalProxyFromEnv } }));

afterEach(() => vi.unstubAllGlobals());

const windowsSettings = [
  "    ProxyEnable    REG_DWORD    0x1",
  "    ProxyServer    REG_SZ    127.0.0.1:7890",
  "    ProxyOverride    REG_SZ    localhost;192.168.*;*.example.test;<local>",
].join("\r\n");

describe("main process network proxy", () => {
  it("shares Chromium transport across token, model, and MCP HTTP requests without browser cookies", async () => {
    const nodeFetch = vi.fn<typeof fetch>();
    const reply = new Response("test");
    const chromium = vi.fn().mockResolvedValue(reply);
    const request = createChromiumFetch(nodeFetch, chromium);
    const signal = new AbortController().signal;
    const urls = ["https://auth.openai.com/oauth/token", "https://chatgpt.com/backend-api/codex/responses", "http://localhost:8080/mcp"];
    for (const url of urls) {
      const input = new Request(url, { method: "POST", body: "{}" });
      await expect(request(input, { signal })).resolves.toBe(reply);
      expect(chromium).toHaveBeenLastCalledWith(input, { signal, credentials: "omit", bypassCustomProtocolHandlers: true });
    }
    expect(nodeFetch).not.toHaveBeenCalled();
    await request("data:text/plain,test");
    expect(nodeFetch).toHaveBeenCalledWith("data:text/plain,test", undefined);
  });

  it("does not fall back to a direct transport if Chromium rejects a connection", async () => {
    const nodeFetch = vi.fn<typeof fetch>();
    const chromium = vi.fn().mockRejectedValue(new Error("Proxy unreachable"));
    await expect(createChromiumFetch(nodeFetch, chromium)("https://example.test")).rejects.toThrow("Proxy unreachable");
    expect(nodeFetch).not.toHaveBeenCalled();
  });

  it("uses the current URL-specific route for Codex transport and native CLI startup", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const resolveProxy = vi.fn().mockResolvedValue("PROXY 127.0.0.1:7890; DIRECT");
    const network = createNetworkRuntime({ chromiumFetch: vi.fn(), resolveProxy, environment: {} });
    const base = "https://chatgpt.com/backend-api";
    const options = { transport: "websocket-cached" as const };
    await expect(codexProxyOptions(base, options, network)).resolves.toEqual({ transport: "sse" });
    expect(resolveProxy).toHaveBeenCalledWith(`${base}/codex/responses`);
    await expect(network.proxyEnvironmentFor(base)).resolves.toMatchObject({ HTTPS_PROXY: "http://127.0.0.1:7890", NO_PROXY: expect.stringContaining("localhost") });
    resolveProxy.mockResolvedValue("DIRECT; PROXY 127.0.0.1:7890");
    await expect(codexProxyOptions(base, options, network)).resolves.toBe(options);
    await expect(network.proxyEnvironmentFor(base)).resolves.toEqual({});
    resolveProxy.mockResolvedValue("SOCKS5 127.0.0.1:1080");
    await expect(codexProxyOptions(base, options, network)).resolves.toEqual({ transport: "sse" });
    await expect(network.proxyEnvironmentFor(base)).rejects.toThrow("unsupported proxy type");
  });

  it("provides only fixed Windows proxy data to native Node HTTP and stdio workers", () => {
    vi.stubGlobal("fetch", vi.fn());
    const proxy = fixedWindowsProxyEnvironment(windowsSettings);
    const network = createNetworkRuntime({ chromiumFetch: vi.fn(), resolveProxy: vi.fn(), fixedSystemProxy: proxy, environment: {} });
    expect(mocks.setGlobalProxyFromEnv).toHaveBeenLastCalledWith(expect.objectContaining({
      HTTP_PROXY: "http://127.0.0.1:7890",
      HTTPS_PROXY: "http://127.0.0.1:7890",
      NO_PROXY: expect.stringContaining("192.168.0.0/16"),
    }));
    expect(network.fixedSystemProxyEnvironment()).toEqual(proxy);
    expect(fixedWindowsProxyEnvironment(`${windowsSettings}\n    AutoConfigURL    REG_SZ    https://example.test/pac`)).toEqual({});
    expect(fixedWindowsProxyEnvironment(windowsSettings.replace("0x1", "0x0"))).toEqual({});
    expect(fixedWindowsProxyEnvironment(windowsSettings.replace("127.0.0.1:7890", "http://user:secret@127.0.0.1:7890"))).toEqual({});
  });

  it("keeps explicitly configured environment proxies ahead of system proxy detection", async () => {
    const nativeFetch = vi.fn();
    vi.stubGlobal("fetch", nativeFetch);
    const resolveProxy = vi.fn();
    const network = createNetworkRuntime({ chromiumFetch: vi.fn(), resolveProxy, environment: { https_proxy: "http://proxy.test:8080", no_proxy: "example.test" } });
    expect(globalThis.fetch).toBe(nativeFetch);
    await expect(network.proxyEnvironmentFor("https://api.anthropic.com")).resolves.toMatchObject({ HTTPS_PROXY: "http://proxy.test:8080/", NO_PROXY: expect.stringContaining("example.test") });
    expect(resolveProxy).not.toHaveBeenCalled();
  });
});
