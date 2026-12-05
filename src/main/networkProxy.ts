import http from "node:http";

type ProxyEnv = Record<string, string>;
type ProxyResolver = (url: string) => Promise<string>;
type ChromiumFetch = (input: string | Request, init?: RequestInit & { bypassCustomProtocolHandlers?: boolean }) => Promise<Response>;

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]", "::1"];

export interface NetworkRuntime {
  resolveRoute(url: string): Promise<string>;
  proxyEnvironmentFor(url: string): Promise<ProxyEnv>;
  fixedSystemProxyEnvironment(): ProxyEnv;
}

function withBypass(proxy: ProxyEnv, existing?: string): ProxyEnv {
  const bypass = (existing ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  return {
    ...proxy,
    NO_PROXY: [...new Set([...LOOPBACK, ...bypass])].join(","),
    NODE_USE_ENV_PROXY: "1",
  };
}

function proxyFromEnvironment(env: NodeJS.ProcessEnv): ProxyEnv {
  const normalize = (value: string | undefined) => {
    if (!value) return undefined;
    try {
      const url = new URL(value.includes("://") ? value : `http://${value}`);
      return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
    } catch { return undefined; }
  };
  const httpProxy = normalize(env.http_proxy || env.HTTP_PROXY || env.all_proxy || env.ALL_PROXY);
  const httpsProxy = normalize(env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY);
  if (!httpProxy && !httpsProxy) return {};
  return withBypass({ ...(httpProxy ? { HTTP_PROXY: httpProxy } : {}), ...(httpsProxy ? { HTTPS_PROXY: httpsProxy } : {}) }, env.no_proxy ?? env.NO_PROXY);
}

export function createChromiumFetch(nodeFetch: typeof fetch, chromiumFetch: ChromiumFetch): typeof fetch {
  return (input, init) => {
    const request = input instanceof Request;
    const url = request ? input.url : String(input);
    if (!/^https?:\/\//i.test(url)) return nodeFetch(input, init);
    // Switch the transport without adding browser cookies or Electron protocol handlers.
    return chromiumFetch(request ? input : url, { ...init, credentials: "omit", bypassCustomProtocolHandlers: true });
  };
}

export function createNetworkRuntime(options: {
  chromiumFetch: ChromiumFetch;
  resolveProxy: ProxyResolver;
  fixedSystemProxy?: ProxyEnv;
  environment?: NodeJS.ProcessEnv;
}): NetworkRuntime {
  const fixedProxy = options.fixedSystemProxy ?? {};
  const explicitProxy = proxyFromEnvironment(options.environment ?? process.env);
  const legacyProxy = explicitProxy.NO_PROXY ? explicitProxy : fixedProxy;
  if (legacyProxy.NO_PROXY) {
    const nodeHttp = http as typeof http & { setGlobalProxyFromEnv?: (env: ProxyEnv) => () => void };
    nodeHttp.setGlobalProxyFromEnv?.(legacyProxy);
  }
  // Some provider SDKs only use global fetch. Install Chromium transport once at
  // the composition root, while keeping route/configuration state instance-local.
  if (!explicitProxy.NO_PROXY) globalThis.fetch = createChromiumFetch(globalThis.fetch, options.chromiumFetch);

  const resolveRoute = async (url: string): Promise<string> => {
    if (explicitProxy.NO_PROXY) return "ENV";
    return options.resolveProxy(url);
  };

  return {
    resolveRoute,
    async proxyEnvironmentFor(url) {
      if (explicitProxy.NO_PROXY) return { ...explicitProxy };
      const route = await resolveRoute(url);
      const proxy = httpProxyForRoute(route);
      if (proxy) return withBypass({ HTTP_PROXY: proxy, HTTPS_PROXY: proxy }, fixedProxy.NO_PROXY);
      if (isDirectProxyRoute(route)) return {};
      throw new Error("This native connection requires an HTTP or HTTPS proxy; the system selected an unsupported proxy type.");
    },
    fixedSystemProxyEnvironment() {
      return { ...fixedProxy };
    },
  };
}

export function httpProxyForRoute(route: string): string | undefined {
  const [first] = route.split(";", 1);
  const match = /^(PROXY|HTTP|HTTPS)\s+(\S+)$/i.exec(first.trim());
  if (!match) return undefined;
  try {
    return new URL(`${match[1].toUpperCase() === "HTTPS" ? "https" : "http"}://${match[2]}`).origin;
  } catch {
    return undefined;
  }
}

export function isDirectProxyRoute(route: string): boolean {
  return route.split(";", 1)[0].trim().toUpperCase() === "DIRECT";
}

export function fixedWindowsProxyEnvironment(settings: string): ProxyEnv {
  const values = new Map(settings.split(/\r?\n/).flatMap((line) => {
    const match = /^\s*(\w+)\s+REG_\w+\s+(.*)$/.exec(line);
    return match ? [[match[1], match[2].trim()] as const] : [];
  }));
  if (values.get("ProxyEnable") !== "0x1" || values.get("AutoConfigURL") || values.get("AutoDetect") === "0x1") return {};
  const server = values.get("ProxyServer");
  if (!server) return {};
  const servers = server.includes("=") ? Object.fromEntries(server.split(";").map((item) => item.trim().split("=", 2))) : { http: server, https: server };
  const proxy: ProxyEnv = {};
  for (const protocol of ["http", "https"]) {
    const address = servers[protocol]?.trim();
    if (!address) continue;
    try {
      const url = new URL(address.includes("://") ? address : `http://${address}`);
      if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) proxy[`${protocol.toUpperCase()}_PROXY`] = url.origin;
    } catch { /* Leave unsupported manual proxy values to Chromium. */ }
  }
  if (!Object.keys(proxy).length) return {};
  const bypass = (values.get("ProxyOverride") ?? "").split(";").flatMap((value) => {
    const rule = value.trim();
    const subnet = /^(\d{1,3}(?:\.\d{1,3}){0,2})\.\*$/.exec(rule);
    if (subnet) {
      const octets = subnet[1].split(".");
      const base = [...octets, ...Array(4 - octets.length).fill("0")].join(".");
      const last = [...octets, ...Array(4 - octets.length).fill("255")].join(".");
      return [`${base}/${octets.length * 8}`, `${base}-${last}`];
    }
    if (rule.startsWith("*.")) return [rule.slice(1)];
    return rule && !/[<>*]/.test(rule) ? [rule] : [];
  });
  return withBypass(proxy, bypass.join(","));
}
