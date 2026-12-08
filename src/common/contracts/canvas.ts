import type { FileArtifactRef } from "../fileArtifacts";
import type { FileMentionRef } from "../fileMentions";
import type { JarvisMessagePart } from "../messageParts";
import type { NodeStateColor } from "../nodeState";
import type { SelectionContextNote } from "../selectionContext";
import type { LlmUsage } from "../telemetry";
import type { ModelRefDto, ThinkingLevelDto } from "./workspace";

export interface ToolCallDto {
  id: string;
  name: string;
  state: "start" | "update" | "end";
  isError: boolean;
  summary?: string;
  args?: unknown;
  details?: unknown;
  /** Undefined when historical provider output did not persist timing. */
  startedAt?: number;
  updatedAt?: number;
}

export interface CanvasMessageDto {
  role: "user" | "assistant" | "tool" | "skill" | "checkpoint";
  text: string;
  thinking?: string;
  parts?: JarvisMessagePart[];
  images?: { data: string; mimeType: string }[];
  fileMentions?: FileMentionRef[];
  selectionNotes?: SelectionContextNote[];
  artifacts?: FileArtifactRef[];
  seq: number;
  usage?: Partial<LlmUsage>;
  meta?: unknown;
  checkpoint?: {
    id: string;
    kind: "context" | "frozen-branch";
    reason?: "manual" | "threshold" | "overflow";
    createdAt: number;
    coverage: { fromSeq: number; toSeq: number };
    retainedTail?: { fromSeq: number; toSeq: number };
    diagnostics: {
      before: { tokens: number; exact: boolean };
      after: { tokens: number; exact: boolean };
    };
    summaryUsage?: {
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
      exact: boolean;
    };
  };
  toolCall?: ToolCallDto;
  skillEvent?: {
    eventId: string;
    action: "skill-enabled" | "skill-disabled";
    skillId: string;
    name: string;
    sourcePath: string;
    hash: string;
  };
}

export interface NodeSeedDto {
  text: string;
  from: string;
  parent: string;
}

export interface NodeBranchPointDto {
  sourceNodeId: string;
  sourceMessageSeq: number;
}

export interface SkillDiagnosticDto {
  level: "info" | "warn" | "error";
  code: string;
  message: string;
  path?: string;
}

export interface SkillEffectiveDto {
  id: string;
  name: string;
  description: string;
  sourceScope: "global" | "project";
  sourcePath: string;
  hash: string;
  diagnostics: SkillDiagnosticDto[];
}

export interface CanvasNodeDto {
  id: string;
  sessionId: string;
  projectId: string;
  parentId?: string;
  delegation?: {
    source: { nodeId: string; turnId: string; toolCallId: string };
    task: { title: string; prompt: string; workingInstructions?: string };
    initial: {
      modelSelection?: string | ModelRefDto;
      thinkingLevel?: ThinkingLevelDto;
      capabilities: string[];
      projectRoots: string[];
      executionPromptSnapshot: string;
    };
  };
  delegationStatus?: "running" | "delivered" | "undelivered";
  title: string;
  titleState?: "default" | "manual";
  seed?: NodeSeedDto;
  hasFrozenContext?: boolean;
  frozenContextMessageCount?: number;
  frozenContextTokenEstimate?: number;
  systemPrompt?: string;
  model?: string | ModelRefDto;
  thinkingLevel?: ThinkingLevelDto;
  stateColor?: NodeStateColor;
  archived?: boolean;
  layout?: { x: number; y: number; width: number; height: number };
  branchPoint?: NodeBranchPointDto;
  messages: CanvasMessageDto[];
  skills?: SkillEffectiveDto[];
  skillContext?: {
    eventIds: string[];
    cacheKey: string;
    firstDivergence: "skill-context-tail" | "none";
    mode: "system" | "structured-user";
  };
}
