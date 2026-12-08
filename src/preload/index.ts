import type { ExternalPromptInput } from "../common/externalPrompt";
import { contextBridge, ipcRenderer } from "electron";
import type { IpcInvokeChannel } from "../common/ipcChannels";
import { decodeIpcError, IpcRemoteError } from "../common/ipcErrors";
import { isRevisionedEventEnvelope, type EventSnapshotDto, type RevisionedEventEnvelope, type RevisionedEventStream } from "../common/events";
import type { CanvasNodeDto, NodeSeedDto } from "../common/contracts/canvas";
import type { MemoryListDto, MemoryRecordDto, MemoryStatsDto, MemoryWriteDto } from "../common/contracts/memory";
import type { ProjectDto, SessionDto, ThinkingLevelDto } from "../common/contracts/workspace";
import type { FileMentionRef } from "../common/fileMentions";
import type { ComposerBudgetPreviewInput } from "../common/composerBudget";
import type { SelectionContextNote } from "../common/selectionContext";
import type { AgentMetricTotals } from "../common/telemetry";
import type { McpConfigInput, McpSafeServerDto, McpSettingsSnapshot, McpSaveRequest, McpScopeContext } from "../common/mcp";
import type { LiveTurnEvent, LiveTurnSnapshot } from "../common/liveTurns";
import type { FileArtifactActionRequest, FileArtifactActionResult } from "../common/fileArtifacts";
import type { ApprovalCenterEvent, ApprovalDecision, ApprovalRequest } from "../common/approval";
import type { PermissionSettingsDto, UpdatePermissionsResult } from "../common/settings";

import type {
  ExternalAgentEvent,
  ExternalAgentHistorySession,
  ExternalAgentProject,
  ExternalAgentProjectCandidate,
  ExternalAgentSessionDto,
  ExternalAgentTool,
  ExternalModelCatalogSnapshot,
  ExternalModelOption,
} from "../common/externalAgents";
import {
  parseFileListResult,
  parseFilePreviewResult,
  parseFileSearchResult,
  type FileListResult,
  type FilePreviewResult,
  type FileSearchRequest,
  type FileSearchResult,
  type FileWorkspaceRequest,
} from "../common/filePreview";

type CanvasEvent = { nodeId: string; type: string; payload?: unknown };
type MemoryEvent = { type: "changed" | "extraction" | "autodream"; [key: string]: unknown };

const invoke = async <T>(channel: IpcInvokeChannel, ...args: unknown[]): Promise<T> => {
  try {
    return await ipcRenderer.invoke(channel, ...args) as T;
  } catch (error) {
    const decoded = decodeIpcError(error);
    if (decoded) throw new IpcRemoteError(decoded);
    throw error;
  }
};

const snapshotEvents = <T>(stream: RevisionedEventStream, afterRevision: number): Promise<EventSnapshotDto<T>> =>
  invoke("event:snapshot", { stream, afterRevision });

function subscribeRevisioned<T>(
  channel: "externalAgent:event" | "memory:event" | "mcp:status",
  stream: RevisionedEventStream,
  listener: (payload: T) => void,
): () => void {
  let disposed = false;
  let lastRevision = 0;
  let recovering: Promise<void> | undefined;
  const queued = new Map<number, RevisionedEventEnvelope<T>>();

  const apply = (envelope: RevisionedEventEnvelope<T>) => {
    if (disposed || envelope.stream !== stream || envelope.revision <= lastRevision) return;
    if (envelope.revision !== lastRevision + 1) {
      queued.set(envelope.revision, envelope);
      void recover();
      return;
    }
    lastRevision = envelope.revision;
    listener(envelope.payload);
  };
  const drain = () => {
    for (;;) {
      const next = queued.get(lastRevision + 1);
      if (!next) break;
      queued.delete(next.revision);
      apply(next);
    }
  };
  const recover = (): Promise<void> => {
    if (recovering) return recovering;
    recovering = snapshotEvents<T>(stream, lastRevision)
      .then((snapshot) => {
        if (disposed) return;
        const events = [...snapshot.events].sort((a, b) => a.revision - b.revision);
        if (snapshot.truncated && events[0]) lastRevision = events[0].revision - 1;
        for (const event of events) apply(event);
        drain();
      })
      .finally(() => { recovering = undefined; });
    return recovering;
  };
  const wrapped = (_event: Electron.IpcRendererEvent, value: unknown) => {
    if (!isRevisionedEventEnvelope(value)) {
      listener(value as T);
      return;
    }
    apply(value as RevisionedEventEnvelope<T>);
  };
  ipcRenderer.on(channel, wrapped);
  void recover();
  return () => { disposed = true; ipcRenderer.removeListener(channel, wrapped); };
}

const api = {
  platform: process.platform,
  lifecycle: {
    ready: () => ipcRenderer.send("renderer:ready"),
    reportError: (report: unknown) => ipcRenderer.send("diagnostics:renderer-error", report),
  },
  canvas: {
    list: (sessionId: string): Promise<CanvasNodeDto[]> => invoke("node:list", sessionId),
    plan: (nodeId: string): Promise<any> => invoke("node:plan", nodeId),
    open: (sessionId: string): Promise<CanvasNodeDto[]> => invoke("node:open", sessionId),
    create: (arg: { sessionId: string; parentId?: string; seed?: NodeSeedDto; title?: string; includeParentContext?: boolean }): Promise<CanvasNodeDto> =>
      invoke("node:create", arg),
    branchFromMessage: (arg: { nodeId: string; sourceSeq: number; mode: "new-session" | "canvas-node" }): Promise<any> =>
      invoke("node:branchFromMessage", arg),
    send: (nodeId: string, text: string, images?: { data: string; mimeType: string }[], skillIds?: string[], mentions?: FileMentionRef[], selectionNotes?: SelectionContextNote[]): Promise<{ ok: boolean; recovered?: "overflow"; reason?: string; errors?: Array<{ root: string; path: string; code: string; message: string }> }> =>
      invoke("node:send", { nodeId, text, images, skillIds, mentions, selectionNotes }),
    fileCandidates: (nodeId: string, query?: string): Promise<{ ok: boolean; candidates?: Array<{ root: string; rootName: string; path: string; kind: "file" }>; reason?: string }> =>
      invoke("node:fileCandidates", { nodeId, query }),
    abort: (nodeId: string): Promise<{ ok: boolean }> => invoke("node:abort", nodeId),
    compact: (nodeId: string): Promise<{ ok: boolean; node?: CanvasNodeDto; reason?: string; error?: string }> => invoke("node:compact", nodeId),
    regenerate: (nodeId: string): Promise<{ ok: boolean }> => invoke("node:regenerate", nodeId),
    editResend: (arg: { nodeId: string; seq: number; text: string }): Promise<{ ok: boolean }> =>
      invoke("node:editResend", arg),
    delete: (nodeId: string): Promise<{ ok: boolean; deletedIds: string[] }> =>
      invoke("node:delete", nodeId),
    setSystemPrompt: (nodeId: string, text: string): Promise<{ ok: boolean }> =>
      invoke("node:setSystemPrompt", { nodeId, text }),
    update: (nodeId: string, patch: { title?: string; stateColor?: "idle"; archived?: boolean }): Promise<{ ok: boolean; node?: CanvasNodeDto }> =>
      invoke("node:update", { nodeId, ...patch }),
    updateLayout: (nodeId: string, layout: { x: number; y: number; width: number; height: number }): Promise<any> =>
      invoke("node:updateLayout", { nodeId, layout }),
    updateLayouts: (items: Array<{ id: string; layout: { x: number; y: number; width: number; height: number } }>): Promise<any> =>
      invoke("node:updateLayouts", items),
    setModel: (nodeId: string, model: string | { providerId: string; modelId: string }): Promise<{ ok: boolean }> =>
      invoke("node:setModel", { nodeId, model }),
    setThinkingLevel: (nodeId: string, thinkingLevel: ThinkingLevelDto): Promise<{ ok: boolean }> =>
      invoke("node:setThinkingLevel", { nodeId, thinkingLevel }),
    models: (): Promise<{ id: string; name: string }[]> => invoke("node:models"),
    budget: (nodeId: string, preview?: ComposerBudgetPreviewInput): Promise<{
      withoutAncestors: number;
      withAncestors: number;
      estimated: boolean;
      model?: { providerId: string; modelId: string };
      contextWindowTokens?: number;
      reserveOutputTokens?: number;
      safeInputBudget?: number;
      projectedInputTokens?: number;
      fixedContextTokens?: number;
      nodeLocalTailBudgetTokens?: number;
      overflowTokens?: number;
      status?: "ok" | "needs-compaction" | "fixed-context-overflow" | "model-unavailable";
      source?: "exact" | "mixed" | "estimated";
      diagnostic?: string;
      preview?: { files: number; images: number; skills: number; selectionNotes?: number; selectionError?: string; errors?: Array<{ root: string; path: string; code: string; message: string }> };
    }> =>
      invoke("node:budget", preview ? { nodeId, preview } : nodeId),
    trace: (nodeId: string): Promise<any> => invoke("node:trace", nodeId),
    metrics: (nodeId: string): Promise<AgentMetricTotals | undefined> => invoke("node:metrics", nodeId),
    onTrace: (listener: (snapshot: any) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, snapshot: any) => listener(snapshot);
      ipcRenderer.on("node:trace:update", handler);
      return () => ipcRenderer.removeListener("node:trace:update", handler);
    },
    reset: (nodeId: string): Promise<{ ok: boolean }> => invoke("node:reset", nodeId),
    skills: (nodeId: string): Promise<any> => invoke("node:skills", nodeId),
    enableSkill: (nodeId: string, skillId: string): Promise<any> =>
      invoke("node:enableSkill", { nodeId, skillId }),
    disableSkill: (nodeId: string, skillId: string): Promise<any> =>
      invoke("node:disableSkill", { nodeId, skillId }),
    decideApproval: (decision: ApprovalDecision): Promise<{ ok: boolean; reason?: string }> =>
      invoke("approval:decide", decision),
    onEvent: (cb: (e: CanvasEvent) => void) => {
      const l = (_: unknown, d: CanvasEvent) => cb(d);
      ipcRenderer.on("canvas:event", l);
      return () => ipcRenderer.removeListener("canvas:event", l);
    },
    liveTurns: (): Promise<LiveTurnSnapshot[]> => invoke("turns:list"),
    liveTurn: (nodeId: string): Promise<LiveTurnSnapshot | undefined> => invoke("turn:current", nodeId),
    listApprovals: (): Promise<ApprovalRequest[]> => invoke("approval:list"),
    onApproval: (cb: (event: ApprovalCenterEvent) => void) => {
      const listener = (_event: unknown, data: ApprovalCenterEvent) => cb(data);
      ipcRenderer.on("canvas:approval", listener);
      return () => ipcRenderer.removeListener("canvas:approval", listener);
    },
    onLiveTurn: (cb: (event: LiveTurnEvent) => void) => {
      const l = (_: unknown, event: LiveTurnEvent) => cb(event);
      ipcRenderer.on("canvas:live-turn", l);
      return () => ipcRenderer.removeListener("canvas:live-turn", l);
    },
  },
  settings: {
    get: (): Promise<any> => invoke("settings:get"),
    set: (patch: any): Promise<any> => invoke("settings:set", patch),
    setLocale: (locale: "zh-CN" | "en"): void => ipcRenderer.send("settings:locale", locale),

    setPermissions: (patch: Partial<PermissionSettingsDto>): Promise<UpdatePermissionsResult> =>
      invoke("settings:setPermissions", patch),
    setGlobalModel: (model: { providerId: string; modelId: string; thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max" }): Promise<{ ok: boolean }> =>
      invoke("settings:setGlobalModel", model),
    addProviderModel: (input: any): Promise<{ ok: boolean }> => invoke("settings:addProviderModel", input),
    loginProvider: (providerId: string): Promise<any> => invoke("settings:loginProvider", providerId),
    cancelLoginProvider: (providerId: string): Promise<{ ok: boolean }> => invoke("settings:cancelLoginProvider", providerId),
    logoutProvider: (providerId: string): Promise<any> => invoke("settings:logoutProvider", providerId),
    respondToAuthPrompt: (response: any): void => { ipcRenderer.send("settings:auth-prompt-response", response); },
    onAuthPrompt: (listener: (prompt: any) => void) => {
      const wrapped = (_event: Electron.IpcRendererEvent, prompt: any) => listener(prompt);
      ipcRenderer.on("settings:auth-prompt", wrapped);
      return () => ipcRenderer.removeListener("settings:auth-prompt", wrapped);
    },
    onAuthEvent: (listener: (event: any) => void) => {
      const wrapped = (_event: Electron.IpcRendererEvent, authEvent: any) => listener(authEvent);
      ipcRenderer.on("settings:auth-event", wrapped);
      return () => ipcRenderer.removeListener("settings:auth-event", wrapped);
    },
    deleteProviderModel: (model: { providerId: string; modelId: string }): Promise<{ ok: boolean }> =>
      invoke("settings:deleteProviderModel", model),
    deleteProvider: (providerId: string): Promise<{ ok: boolean }> => invoke("settings:deleteProvider", providerId),
    refreshModelCatalog: (): Promise<{ status: string; fetchedAt?: string; providerCount: number; modelCount: number; diagnostics: Array<{ code: string; message: string; field?: string }> }> =>
      invoke("settings:refreshModelCatalog"),
    openModelsJson: (): Promise<{ ok: boolean; path: string; error?: string }> =>
      invoke("settings:openModelsJson"),
    skills: (projectId?: string): Promise<any> => invoke("settings:skills", projectId),
    addSkillSource: (path: string): Promise<any> => invoke("settings:addSkillSource", path),
    removeSkillSource: (path: string): Promise<any> => invoke("settings:removeSkillSource", path),
    openSkillSource: (path: string): Promise<any> => invoke("settings:openSkillSource", path),
  },
  mcp: {
    list: (projectId?: string): Promise<McpSettingsSnapshot> => invoke("mcp:list", { projectId }),
    get: (id: string, context?: McpScopeContext): Promise<McpSafeServerDto | undefined> => invoke("mcp:get", { id, ...context }),
    save: (config: McpConfigInput, options?: Omit<McpSaveRequest, "config">): Promise<{ ok: boolean; config?: McpConfigInput; issues?: Array<{ code: string; path: string; message: string }> }> => invoke("mcp:save", { config, ...options }),
    remove: (id: string, context?: McpScopeContext): Promise<{ ok: boolean }> => invoke("mcp:remove", { id, ...context }),
    setEnabled: (id: string, enabled: boolean, context?: McpScopeContext): Promise<{ ok: boolean; config?: McpConfigInput }> => invoke("mcp:setEnabled", { id, enabled, ...context }),
    consent: (id: string, revision: number, context?: McpScopeContext): Promise<{ ok: boolean; status: unknown }> => invoke("mcp:consent", { id, revision, ...context }),
    test: (id: string, consented?: boolean, context?: McpScopeContext): Promise<{ ok: boolean; status: unknown; catalog?: { revision: number; toolCount: number } }> => invoke("mcp:test", { id, consented, ...context }),
    reconnect: (id: string, consented?: boolean, context?: McpScopeContext): Promise<{ ok: boolean; status: unknown; catalog?: { revision: number; toolCount: number } }> => invoke("mcp:reconnect", { id, consented, ...context }),
    refresh: (id: string, consented?: boolean, context?: McpScopeContext): Promise<{ ok: boolean; status: unknown; catalog?: { revision: number; toolCount: number } }> => invoke("mcp:refresh", { id, consented, ...context }),
    onStatus: (listener: (status: unknown) => void): (() => void) =>
      subscribeRevisioned("mcp:status", "mcp", listener),
  },
  memory: {
    list: (arg?: { projectId?: string; includeArchived?: boolean }): Promise<MemoryListDto> =>
      invoke("memory:list", arg),
    stats: (): Promise<MemoryStatsDto> => invoke("memory:stats"),
    preview: (id: string): Promise<any> => invoke("memory:preview", id),
    remember: (input: MemoryWriteDto): Promise<MemoryRecordDto | undefined> => invoke("memory:remember", input),
    edit: (arg: { id: string; patch: Partial<MemoryWriteDto> }): Promise<MemoryRecordDto | undefined> => invoke("memory:edit", arg),
    restore: (id: string): Promise<MemoryRecordDto | undefined> => invoke("memory:restore", id),
    purge: (id: string): Promise<MemoryRecordDto | undefined> => invoke("memory:purge", id),
    archive: (id: string, reason?: string): Promise<MemoryRecordDto | undefined> => invoke("memory:archive", { id, reason }),
    forget: (id: string, reason?: string): Promise<MemoryRecordDto | undefined> => invoke("memory:forget", { id, reason }),
    approve: (id: string, overrides?: Partial<MemoryWriteDto>): Promise<MemoryRecordDto | undefined> => invoke("memory:approve", { id, overrides }),
    reject: (id: string, reason?: string): Promise<MemoryRecordDto | undefined> => invoke("memory:reject", { id, reason }),
    autodreamStatus: (): Promise<any> => invoke("memory:autodreamStatus"),
    autodreamRun: (): Promise<any> => invoke("memory:autodreamRun"),
    autodreamCancel: (): Promise<{ ok: boolean }> => invoke("memory:autodreamCancel"),
    onEvent: (cb: (event: MemoryEvent) => void) =>
      subscribeRevisioned("memory:event", "memory", cb),
  },
  externalAgent: {
    list: (): Promise<ExternalAgentSessionDto[]> => invoke("externalAgent:list"),
    models: (arg: { tool: ExternalAgentTool; cwd?: string; forceRefresh?: boolean }): Promise<{
      ok: boolean;
      models?: ExternalModelOption[];
      snapshot?: ExternalModelCatalogSnapshot;
      message?: string;
    }> => invoke("externalAgent:models", arg),
    start: (arg: { tool: ExternalAgentTool; cwd: string; model?: string; resume?: string }): Promise<{
      ok: boolean;
      session?: ExternalAgentSessionDto;
      message?: string;
    }> => invoke("externalAgent:start", arg),
    prompt: (arg: ExternalPromptInput): Promise<{ ok: boolean; message?: string; reason?: "invalid-images" }> =>
      invoke("externalAgent:prompt", arg),
    setModel: (arg: { sessionId: string; model: string }): Promise<{ ok: boolean; message?: string }> =>
      invoke("externalAgent:setModel", arg),
    cancel: (sessionId: string): Promise<{ ok: boolean; message?: string }> =>
      invoke("externalAgent:cancel", { sessionId }),
    respondPermission: (arg: { sessionId: string; requestId: string; optionId?: string | null }): Promise<{ ok: boolean; message?: string }> =>
      invoke("externalAgent:respondPermission", arg),
    answerQuestion: (arg: { sessionId: string; requestId: string; answers: Record<string, string[]> }): Promise<{ ok: boolean; message?: string }> =>
      invoke("externalAgent:answerQuestion", arg),
    stop: (sessionId: string): Promise<{ ok: boolean; message?: string }> =>
      invoke("externalAgent:stop", { sessionId }),
    pickDir: (): Promise<{ canceled: boolean; path?: string }> => invoke("externalAgent:pickDir"),
    projects: {
      list: (): Promise<ExternalAgentProject[]> => invoke("externalAgent:projects:list"),
      discover: (): Promise<{ ok: boolean; candidates?: ExternalAgentProjectCandidate[]; message?: string }> =>
        invoke("externalAgent:projects:discover"),
      add: (cwds: string[]): Promise<{ ok: boolean; projects?: ExternalAgentProject[]; message?: string }> =>
        invoke("externalAgent:projects:add", { cwds }),
      remove: (cwd: string): Promise<{ ok: boolean; projects?: ExternalAgentProject[]; message?: string }> =>
        invoke("externalAgent:projects:remove", { cwd }),
    },
    history: {
      list: (arg: { cwd: string; limit?: number }): Promise<{
        ok: boolean;
        sessions?: ExternalAgentHistorySession[];
        message?: string;
      }> => invoke("externalAgent:history:list", arg),
      open: (arg: {
        tool: ExternalAgentTool;
        nativeSessionId: string;
        cwd: string;
        title?: string;
      }): Promise<{
        ok: boolean;
        session?: ExternalAgentSessionDto;
        events?: ExternalAgentEvent[];
        message?: string;
      }> => invoke("externalAgent:history:open", arg),
    },
    onEvent: (cb: (event: ExternalAgentEvent) => void) =>
      subscribeRevisioned("externalAgent:event", "external-agent", cb),
  },
  projects: {
    list: (): Promise<ProjectDto[]> => invoke("project:list"),
    create: (input?: string | { name?: string; sourceRoots?: string[] }): Promise<ProjectDto> => invoke("project:create", input),
    rename: (id: string, name: string): Promise<any> =>
      invoke("project:rename", { id, name }),
    update: (id: string, input: { name: string; sourceRoots: string[]; showArchivedChildren?: boolean; defaultModel?: { providerId: string; modelId: string }; defaultThinkingLevel?: ThinkingLevelDto }): Promise<any> =>
      invoke("project:update", { id, ...input }),
    delete: (id: string): Promise<any> => invoke("project:delete", id),
    pin: (id: string, pinned: boolean): Promise<any> =>
      invoke("project:pin", { id, pinned }),
    updateUi: (id: string, ui: { activeSessionId?: string }): Promise<any> =>
      invoke("project:updateUi", { id, ui }),
    pickSourceRoot: (): Promise<{ canceled: boolean; path?: string }> =>
      invoke("project:pickSourceRoot"),
  },
  files: {
    list: async (request: FileWorkspaceRequest): Promise<FileListResult> =>
      parseFileListResult(await invoke("file:list", request)),
    search: async (request: FileSearchRequest): Promise<FileSearchResult> =>
      parseFileSearchResult(await invoke("file:search", request)),
    preview: async (request: FileWorkspaceRequest): Promise<FilePreviewResult> =>
      parseFilePreviewResult(await invoke("file:preview", request)),
    open: (request: FileWorkspaceRequest): Promise<{ ok: boolean; error?: string }> =>
      invoke("file:open", request),
  },
  artifacts: {
    action: (request: FileArtifactActionRequest): Promise<FileArtifactActionResult> =>
      invoke("artifact:action", request),
  },
  sessions: {
    list: (projectId: string): Promise<SessionDto[]> => invoke("session:list", projectId),
    create: (projectId: string, title?: string): Promise<SessionDto> =>
      invoke("session:create", { projectId, title }),
    rename: (id: string, title: string): Promise<any> =>
      invoke("session:rename", { id, title }),
    archive: (id: string, archived: boolean): Promise<{ ok: boolean }> => invoke("session:archive", { id, archived }),
    delete: (id: string): Promise<any> => invoke("session:delete", id),
    updateUi: (id: string, ui: { activeNodeId?: string; mode?: "chat" | "canvas" }): Promise<any> =>
      invoke("session:updateUi", { id, ui }),
  },
  onMenu: (cb: (action: string) => void) => {
    const l = (_: unknown, action: string) => cb(action);
    ipcRenderer.on("menu:action", l);
    return () => ipcRenderer.removeListener("menu:action", l);
  },
  onFullScreen: (cb: (fullscreen: boolean) => void) => {
    const l = (_: unknown, fullscreen: boolean) => cb(fullscreen);
    ipcRenderer.on("window:fullscreen", l);
    return () => ipcRenderer.removeListener("window:fullscreen", l);
  },
};

contextBridge.exposeInMainWorld("api", api);

export type CanvasApi = typeof api;
