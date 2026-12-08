import type { FileArtifactRef } from "../../../common/fileArtifacts";
import { artifactIdFromLink, artifactLink } from "../../../common/fileArtifacts";

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Build once per message so streaming renders do not repeatedly scan every artifact. */
export function createArtifactResolver(artifacts: readonly FileArtifactRef[]) {
  const index = new Map<string, FileArtifactRef | null>();
  for (const artifact of artifacts) {
    for (const identity of [artifact.name, artifact.displayPath, artifact.project?.path]) {
      if (!identity) continue;
      const key = normalizePath(identity);
      const existing = index.get(key);
      if (!index.has(key)) index.set(key, artifact);
      else if (existing?.id !== artifact.id) index.set(key, null);

    }
  }

  return (value: string): FileArtifactRef | undefined => {
    let path = value.trim();
    if (/^file:/i.test(path)) {
      try {
        const url = new URL(path);
        if (url.hostname && url.hostname !== "localhost") return undefined;
        path = decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:\/)/, "$1");
      } catch { return undefined; }
    } else if (/^[a-z][a-z\d+.-]*:/i.test(path) && !/^[A-Za-z]:[\\/]/.test(path)) {
      return undefined;
    }
    const exact = index.get(normalizePath(path));
    if (exact) return exact;
    try { return index.get(normalizePath(decodeURIComponent(path))) ?? undefined; } catch { return undefined; }
  };
}

/** Match registered identities only; a basename must identify exactly one file. */
export function artifactForPath(value: string, artifacts: FileArtifactRef[]): FileArtifactRef | undefined {
  return createArtifactResolver(artifacts)(value);
}

interface MarkdownNode {
  type: string;
  value?: string;
  url?: string;
  children?: MarkdownNode[];
}

/** Operate on parsed nodes so link destinations, code and images stay intact. */
export function remarkArtifactLinks(artifacts: FileArtifactRef[] = []) {
  const resolveArtifact = createArtifactResolver(artifacts);
  const identities = [...new Set(artifacts.flatMap((artifact) => [artifact.displayPath, artifact.project?.path, artifact.name]
    .filter((value): value is string => Boolean(value))))].sort((a, b) => b.length - a.length);
  const expression = identities.length ? new RegExp(identities.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
  const pathCharacter = /[\p{L}\p{N}_./\\%~-]/u;
  function visit(node: MarkdownNode) {
    if (node.type === "link" || node.type === "definition") {
      const existingId = artifactIdFromLink(node.url);
      if (existingId) {
        node.url = artifactLink({ id: existingId });
        return;
      }
      const artifact = resolveArtifact(node.url ?? "");
      if (artifact) node.url = artifactLink(artifact);
      return;
    }
    if (["code", "inlineCode", "image", "imageReference", "linkReference", "html"].includes(node.type)) return;
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== "text" || !expression) { visit(child); return [child]; }
      const value = child.value ?? "";
      const parts: MarkdownNode[] = [];
      let end = 0;
      for (const match of value.matchAll(expression)) {
        const start = match.index!;
        const next = start + match[0].length;
        // A filename inside a different path or a longer filename is not this file.
        if ((start > 0 && pathCharacter.test(value[start - 1]!)) || (next < value.length && /[\p{L}\p{N}_/\\%~-]/u.test(value[next]!))) continue;
        if (value[next] === "." && next + 1 < value.length && pathCharacter.test(value[next + 1]!)) continue;
        const artifact = resolveArtifact(match[0]);
        if (!artifact) continue;
        if (start > end) parts.push({ type: "text", value: value.slice(end, start) });
        parts.push({ type: "link", url: artifactLink(artifact), children: [{ type: "text", value: match[0] }] });
        end = next;
      }
      if (!parts.length) return [child];
      if (end < value.length) parts.push({ type: "text", value: value.slice(end) });
      return parts;
    });
  }
  return visit;
}
