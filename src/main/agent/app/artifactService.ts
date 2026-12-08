import { existsSync, realpathSync } from "node:fs";
import { basename, extname, isAbsolute, relative, resolve } from "node:path";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type {
  FileArtifactKind,
  FileArtifactOperation,
  FileArtifactRecord,
  FileArtifactRef,
} from "../../../common/fileArtifacts";
import type { StorePort } from "../ports";
import { roleOf, textOf } from "../core/context";
import { discoverArtifactPaths, operationFromArtifactDetails, persistedArtifactRecords } from "./fileArtifacts";
import type { CanvasNode, CanvasRuntimeDeps } from "./sessionTypes";

export interface ArtifactService {
  artifactRecordsFromMessage(node: CanvasNode, message: AgentMessage): FileArtifactRecord[];
  artifactsForAssistantMessage(node: CanvasNode, seq: number): FileArtifactRef[] | undefined;
  publicMetaOf(meta: unknown): unknown;
}

export function createArtifactService(store: StorePort, registry: CanvasRuntimeDeps["fileArtifacts"]): ArtifactService {
  function artifactKindForPath(path: string): FileArtifactKind {
    const extension = extname(path).toLowerCase();
    if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg"].includes(extension)) return "image";
    if ([".zip", ".tar", ".gz", ".tgz", ".7z", ".rar"].includes(extension)) return "archive";
    if ([".txt", ".md", ".markdown", ".json", ".csv", ".ts", ".tsx", ".js", ".jsx", ".css", ".html", ".py", ".rs", ".go", ".java", ".sh", ".yaml", ".yml", ".toml", ".sql"].includes(extension)) return "text";
    if ([".doc", ".docx", ".pdf", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods"].includes(extension)) return "document";
    return "other";
  }

  function projectIdentityForPath(node: CanvasNode, absolutePath: string): { projectId: string; root: string; path: string } | undefined {
    const project = store.listProjects().find((candidate) => candidate.id === node.projectId);
    if (!project) return undefined;
    let canonicalPath: string;
    try {
      canonicalPath = realpathSync(absolutePath);
    } catch {
      return undefined;
    }
    for (let index = 0; index < project.sourceRoots.length; index += 1) {
      const configuredRoot = resolve(project.sourceRoots[index]!);
      let canonicalRoot: string;
      try {
        canonicalRoot = realpathSync(configuredRoot);
      } catch {
        continue;
      }
      const relativePath = relative(canonicalRoot, canonicalPath);
      if (relativePath === "" || (!relativePath.startsWith("..") && !isAbsolute(relativePath))) {
        return { projectId: node.projectId, root: `project:${index}`, path: relativePath.split("\\").join("/") };
      }
    }
    return undefined;
  }

  function artifactInputForPath(node: CanvasNode, absolutePath: string, operation: FileArtifactOperation): Omit<FileArtifactRecord, "id" | "status" | "version"> {
    const project = projectIdentityForPath(node, absolutePath);
    const canonical = realpathSync(absolutePath);
    return {
      absolutePath: canonical,
      name: basename(canonical),
      displayPath: canonical,
      kind: artifactKindForPath(canonical),
      operation,
      ...(project ? { project } : {}),
    };
  }

  function artifactRecordsFromMessage(node: CanvasNode, message: AgentMessage): FileArtifactRecord[] {
    if (!registry) return [];
    const candidates: Array<{ path: string; operation: FileArtifactOperation }> = [];
    const anyMessage = message as any;
    if (roleOf(message) === "toolResult") {
      const detailsList = Array.isArray(anyMessage.details?.artifacts) ? anyMessage.details.artifacts : [anyMessage.details];
      for (const details of detailsList) {
        const operation = operationFromArtifactDetails(details);
        const path = details && typeof details === "object" && typeof details.absolutePath === "string" ? details.absolutePath : undefined;
        if (operation && path && isAbsolute(path) && existsSync(path)) candidates.push({ path, operation });
      }
    }
    if (roleOf(message) === "assistant") {
      for (const path of discoverArtifactPaths(textOf(message))) candidates.push({ path, operation: "created" });
    }
    const seen = new Set<string>();
    const records: FileArtifactRecord[] = [];
    for (const candidate of candidates) {
      try {
        const input = artifactInputForPath(node, candidate.path, candidate.operation);
        if (seen.has(input.absolutePath)) continue;
        seen.add(input.absolutePath);
        records.push(registry.register(input).record);
      } catch {
        // An artifact candidate is best-effort; the source message remains visible.
      }
    }
    return records;
  }

  function artifactsOf(meta: unknown): FileArtifactRef[] | undefined {
    const records = persistedArtifactRecords(meta);
    if (records.length === 0 || !registry) return undefined;
    const refs = records.map((record) => {
      try {
        return registry.registerRecord(record).ref;
      } catch {
        const { absolutePath: _absolutePath, ...ref } = record;
        return { ...ref, status: "unavailable" as const, error: "The generated file is no longer available." };
      }
    });
    return refs.length > 0 ? refs : undefined;
  }

  function artifactsForAssistantMessage(node: CanvasNode, seq: number): FileArtifactRef[] | undefined {
    if (roleOf(node.messages[seq]) !== "assistant") return undefined;
    if (persistedArtifactRecords(node.metadataByMessage.get(node.messages[seq])).length === 0) return undefined;
    for (let next = seq + 1; next < node.messages.length && roleOf(node.messages[next]) !== "user"; next += 1) {
      if (roleOf(node.messages[next]) === "assistant" && persistedArtifactRecords(node.metadataByMessage.get(node.messages[next])).length > 0) return undefined;
    }
    return artifactsOf(node.metadataByMessage.get(node.messages[seq]));
  }

  function publicMetaOf(meta: unknown): unknown {
    if (!meta || typeof meta !== "object") return meta;
    const copy = { ...(meta as Record<string, unknown>) };
    delete copy.fileArtifacts;
    return Object.keys(copy).length > 0 ? copy : undefined;
  }

  return { artifactRecordsFromMessage, artifactsForAssistantMessage, publicMetaOf };
}
