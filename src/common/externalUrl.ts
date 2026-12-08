const EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

export function safeExternalUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (!EXTERNAL_PROTOCOLS.has(url.protocol)) return undefined;
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.hostname) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
