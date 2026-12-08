import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Message } from "@earendil-works/pi-ai";
import type { FileArtifactRecord, FileArtifactRef } from "../../../common/fileArtifacts";
import type { NodeStateColor } from "../../../common/nodeState";
import type { SystemPromptLocale } from "../../../common/systemPrompt";
import type { DelegationMetadata, NodeBranchPoint, NodeLayout } from "../../store/store";
import type { StoredModelSelection } from "../../modelConfig/modelRef";
import type { ThinkingLevel } from "../../modelConfig/thinkingLevels";
import type { McpToolProvider } from "../../mcp/provider";
import type { RetrievalQuery } from "../../memory/retrieval";
import type { MemoryFileAccess } from "../../memory/fileAccess";
import type { ContextModelMetadata } from "../core/budget";
import type { Seed } from "../core/graph";
import type { FrozenNodeContext } from "../core/context";
import type { AgentTool } from "../core/tool";
import type { CompactionServiceDeps } from "./compactionService";
import type {
  AgentTelemetryPort,
  AgentHook,
  ClockPort,
  CommandPort,
  EngineFactory,
  EventSinkPort,
  HookDispatcher,
  IdPort,
  NodeInit,
  StorePort,
} from "../ports";

export interface CanvasNode {
  id: string;
  sessionId: string;
  projectId: string;
  parentId?: string;
  title: string;
  titleState?: "default" | "manual";
  seed?: Seed;
  systemPrompt?: string;
  model?: StoredModelSelection;
  thinkingLevel?: ThinkingLevel;
  stateColor?: NodeStateColor;
  archived?: boolean;
  layout?: NodeLayout;
  frozenContext?: FrozenNodeContext;
  branchPoint?: NodeBranchPoint;
  delegation?: DelegationMetadata;
  messages: AgentMessage[];
  /** Runtime metadata is keyed by message identity, so transcript edits cannot desynchronize parallel arrays. */
  metadataByMessage: Map<AgentMessage, unknown>;
}

export interface CanvasRuntimeDeps {
  store: StorePort;
  events: EventSinkPort;
  ids: IdPort;
  clock: ClockPort;
  getApiKey: () => string | undefined;
  getLocale?: () => SystemPromptLocale;
  command?: CommandPort;
  userDataDir?: string;
  homeDir?: string;
  getDefaultThinkingLevel?: (nodeId: string) => ThinkingLevel | undefined;
  resolveContextModel?: (nodeId: string, selection?: StoredModelSelection) => Promise<ContextModelMetadata>;
  compaction?: {
    summarize: CompactionServiceDeps["summarize"];
    tailBudgetTokens?: number;
    manualTailBudgetTokens?: number;
    maxSummaryOutputTokens?: number;
    attachmentBudgetTokens?: number;
  };
  toolResultMicroCompact?: {
    enabled?: boolean;
    idleGapMinutes?: number;
    keepRecentToolResults?: number;
  };
  titleGenerator?: {
    generate(input: { prompt: string; response?: string; signal?: AbortSignal }): Promise<string>;
  };
  memory?: {
    retrieve(sessionId: string, query: RetrievalQuery): Promise<{ reminder?: string; issues: string[] }>;
    memoryPrompt?(projectId?: string): string | undefined;
    fileAccess?(projectId?: string, context?: { sessionId: string; nodeId: string }): MemoryFileAccess;
    handleCommand(text: string, context: { sessionId: string; nodeId: string; projectId?: string }): Promise<{ handled: boolean; ok: boolean; message?: string }>;
    afterTurn(input: { sessionId: string; nodeId: string; projectId?: string; userText: string; assistantText?: string; sourceKey?: string }): Promise<void>;
  };
  mcp?: McpToolProvider;
  hooks?: AgentHook[];
  onHookError?: (error: unknown, context: { hook: string; phase: string }) => void;
  fileArtifacts?: {
    register(input: Omit<FileArtifactRecord, "id" | "status" | "version"> & { id?: string; version?: string }): { ref: FileArtifactRef; record: FileArtifactRecord };
    registerRecord(record: FileArtifactRecord): { ref: FileArtifactRef; record: FileArtifactRecord };
  };
  createEngine: (hooks: {
    buildContext: (nodeId: string, own: AgentMessage[]) => Message[] | Promise<Message[]>;
    getNodeInit: (nodeId: string) => NodeInit | undefined;
    getTools: (nodeId: string) => AgentTool[];
    events: EventSinkPort;
    dispatcher: HookDispatcher;
    getCurrentTurnId: (nodeId: string) => string | undefined;
    telemetry: AgentTelemetryPort;
  }) => EngineFactory;
}
