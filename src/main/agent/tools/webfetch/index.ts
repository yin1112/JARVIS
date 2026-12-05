import { Type } from "typebox";
import type { ReadonlyAgentTool } from "../../core/tool";
import { limitText, textResult } from "../../core/tool";

const FETCH_TIMEOUT_MS = 8000;
const FETCH_TEXT_LIMIT = 12_000;
const FETCH_READ_LIMIT = 512_000;

function isTextLike(contentType: string) {
  return /^(text\/|application\/(json|xml|xhtml\+xml|rss\+xml)|image\/svg\+xml)/i.test(contentType);
}

async function readBoundedText(response: Response, limit: number) {
  if (!response.body) return { text: "", truncated: false, bytesRead: 0 };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let bytesRead = 0;
  let truncated = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      const remaining = limit - bytesRead;
      if (remaining <= 0) {
        truncated = true;
        await reader.cancel();
        break;
      }

      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      bytesRead += chunk.byteLength;
      chunks.push(decoder.decode(chunk, { stream: true }));

      if (chunk.byteLength < value.byteLength) {
        truncated = true;
        await reader.cancel();
        break;
      }
    }

    chunks.push(decoder.decode());
    return { text: chunks.join(""), truncated, bytesRead };
  } finally {
    reader.releaseLock();
  }
}

function decodeHtmlEntities(input: string) {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return input.replace(/&(#(?:x[0-9a-f]+|\d+)|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const value = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function htmlToText(input: string) {
  return decodeHtmlEntities(
    input
      .replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<\/(p|div|section|article|main|li|h[1-6]|tr|blockquote)>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "- ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractHtmlReadableText(input: string) {
  const cleaned = input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|canvas|template|form|nav|aside|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  const candidates: string[] = [];

  for (const tag of ["article", "main"]) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(cleaned))) {
      const text = htmlToText(match[1]);
      if (text.length >= 200) candidates.push(text);
    }
  }

  if (candidates.length > 0) return candidates.sort((a, b) => b.length - a.length)[0];
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(cleaned)?.[1] ?? cleaned;
  return htmlToText(body);
}

export function createWebFetchTool(fetchImpl: typeof fetch = fetch): ReadonlyAgentTool<{ url: string }, unknown> {
  return {
    name: "web_fetch",
    label: "Fetch Web",
    description: "Fetch bounded readable text from an HTTP(S) URL.",
    parameters: Type.Object({
      url: Type.String({ description: "HTTP or HTTPS URL to fetch" }),
    }),
    readOnly: true,
    execute: async ({ args, signal }) => {
      const url = new URL(String(args.url ?? ""));
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only HTTP(S) URLs are supported");

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      signal?.addEventListener("abort", () => controller.abort(), { once: true });
      try {
        const response = await fetchImpl(url, { signal: controller.signal, redirect: "follow" });
        const contentType = response.headers.get("content-type") ?? "";
        if (!isTextLike(contentType)) throw new Error(`Unsupported content type: ${contentType || "unknown"}`);

        const bounded = await readBoundedText(response, FETCH_READ_LIMIT);
        const readable = contentType.includes("html") ? extractHtmlReadableText(bounded.text) : bounded.text;
        const limited = limitText(readable, FETCH_TEXT_LIMIT);
        return textResult(limited.text, {
          url: String(url),
          finalUrl: response.url,
          status: response.status,
          ok: response.ok,
          contentType,
          bytesRead: bounded.bytesRead,
          sourceTruncated: bounded.truncated,
          truncation: limited.truncation,
        });
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
