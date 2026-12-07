import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Message } from "@earendil-works/pi-ai";
import type { JARVISSkillEvent } from "../skills/types";
import type { JARVISContextAttachment } from "./attachments";

// ---------------------------------------------------------------------------
// ① 领域核心 · JARVIS 业务消息（"材料"）。
//
// pi-ai 的 Message 是 provider 可读的原子；pi-agent-core 的 AgentMessage
// 把它和应用可扩展消息组成 agent 转写。JARVIS 自有的、不可直接发送给 provider
// 的消息必须在此声明，并由 convertToLlm 明确转换或过滤。
// ---------------------------------------------------------------------------

/** 仅供 JARVIS 界面/持久化使用的消息；不会进入 provider 上下文。 */
export interface JARVISUiMessage {
  role: "JarvisUi";
  kind: "chip" | "notice" | "timeline";
  content: string;
  timestamp: number;
}

export type JARVISCompactionReason = "manual" | "threshold" | "overflow";

export interface JARVISSourceRange {
  fromSeq: number;
  toSeq: number;
}

export interface JARVISTokenDiagnostic {
  tokens: number;
  exact: boolean;
}

export interface JARVISBudgetDiagnostics {
  before: JARVISTokenDiagnostic;
  after: JARVISTokenDiagnostic;
  model?: { providerId: string; modelId: string };
  contextWindowTokens?: number;
  reserveOutputTokens?: number;
  projectedInputTokens?: number;
  fixedContextTokens?: number;
  nodeLocalTailBudgetTokens?: number;
  attachmentBudgetTokens?: number;
  overflowTokens?: number;
  accountingSource?: "exact" | "mixed" | "estimated";
  attachments?: {
    selectedCount: number;
    omittedCount: number;
    tokens: number;
    source: "exact" | "mixed" | "estimated";
  };
}

export interface JARVISUsageDiagnostic {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  exact: boolean;
}

export interface JARVISContextCheckpointMessage {
  role: "JarvisContextCheckpoint";
  version: 1;
  id: string;
  nodeId: string;
  createdAt: number;
  reason: JARVISCompactionReason;
  summary: string;
  coverage: JARVISSourceRange;
  retainedTail: JARVISSourceRange;
  diagnostics: JARVISBudgetDiagnostics;
  summaryUsage?: JARVISUsageDiagnostic;
  attachments?: JARVISContextAttachment[];
  invalidatedAt?: number;
}

export interface JARVISSplitTurnContextMessage {
  role: "JarvisSplitTurnContext";
  version: 1;
  id: string;
  nodeId: string;
  createdAt: number;
  sourceTurn: JARVISSourceRange;
  retainedSuffix: JARVISSourceRange;
  summary: string;
  truncated: boolean;
}

export interface JARVISFrozenBranchSummaryMessage {
  role: "JarvisFrozenBranchSummary";
  version: 1;
  id: string;
  childNodeId: string;
  createdAt: number;
  source: JARVISSourceRange & {
    parentNodeId: string;
    fingerprint: string;
  };
  summary: string;
  retainedContext: Message[];
  diagnostics: JARVISBudgetDiagnostics;
}

export type JARVISDerivedContextMessage =
  | JARVISContextCheckpointMessage
  | JARVISSplitTurnContextMessage
  | JARVISFrozenBranchSummaryMessage;

declare module "@earendil-works/pi-agent-core" {
  interface CustomAgentMessages {
    JarvisUi: JARVISUiMessage;
    JarvisSkillEvent: JARVISSkillEvent;
    JarvisContextCheckpoint: JARVISContextCheckpointMessage;
    JarvisSplitTurnContext: JARVISSplitTurnContextMessage;
    JarvisFrozenBranchSummary: JARVISFrozenBranchSummaryMessage;
  }
}

/** JARVIS 的完整 agent 转写：pi 标准消息（"分子"）加业务消息（"材料"）。 */
export type JARVISAgentMessage = AgentMessage;

export function createJARVISContextCheckpoint(
  input: Omit<JARVISContextCheckpointMessage, "role" | "version">,
): JARVISContextCheckpointMessage {
  return { role: "JarvisContextCheckpoint", version: 1, ...input };
}

export function createJARVISSplitTurnContext(
  input: Omit<JARVISSplitTurnContextMessage, "role" | "version">,
): JARVISSplitTurnContextMessage {
  return { role: "JarvisSplitTurnContext", version: 1, ...input };
}

export function createJARVISFrozenBranchSummary(
  input: Omit<JARVISFrozenBranchSummaryMessage, "role" | "version">,
): JARVISFrozenBranchSummaryMessage {
  return { role: "JarvisFrozenBranchSummary", version: 1, ...input };
}

export function serializeJARVISDerivedMessage(msg: AgentMessage): AgentMessage {
  return JSON.parse(JSON.stringify(msg)) as AgentMessage;
}

export function isJARVISContextCheckpoint(msg: AgentMessage | unknown): msg is JARVISContextCheckpointMessage {
  const value = asRecord(msg);
  return (
    value?.role === "JarvisContextCheckpoint" &&
    value.version === 1 &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.nodeId) &&
    isFiniteNumber(value.createdAt) &&
    isReason(value.reason) &&
    typeof value.summary === "string" &&
    isRange(value.coverage) &&
    isRange(value.retainedTail) &&
    isBudgetDiagnostics(value.diagnostics) &&
    (value.summaryUsage === undefined || isUsageDiagnostic(value.summaryUsage)) &&
    (value.attachments === undefined || (Array.isArray(value.attachments) && value.attachments.every(isAttachment))) &&
    (value.invalidatedAt === undefined || isFiniteNumber(value.invalidatedAt))
  );
}

export function isJARVISSplitTurnContext(msg: AgentMessage | unknown): msg is JARVISSplitTurnContextMessage {
  const value = asRecord(msg);
  return (
    value?.role === "JarvisSplitTurnContext" &&
    value.version === 1 &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.nodeId) &&
    isFiniteNumber(value.createdAt) &&
    isRange(value.sourceTurn) &&
    isRange(value.retainedSuffix) &&
    typeof value.summary === "string" &&
    typeof value.truncated === "boolean"
  );
}

export function isJARVISFrozenBranchSummary(msg: AgentMessage | unknown): msg is JARVISFrozenBranchSummaryMessage {
  const value = asRecord(msg);
  const source = asRecord(value?.source);
  const hasFrozenSourceFields = isNonEmptyString(source?.parentNodeId) && isNonEmptyString(source?.fingerprint);
  return (
    value?.role === "JarvisFrozenBranchSummary" &&
    value.version === 1 &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.childNodeId) &&
    isFiniteNumber(value.createdAt) &&
    hasFrozenSourceFields &&
    isRange(source) &&
    typeof value.summary === "string" &&
    Array.isArray(value.retainedContext) &&
    isBudgetDiagnostics(value.diagnostics)
  );
}

export function isJARVISDerivedContextMessage(msg: AgentMessage | unknown): msg is JARVISDerivedContextMessage {
  return isJARVISContextCheckpoint(msg) || isJARVISSplitTurnContext(msg) || isJARVISFrozenBranchSummary(msg);
}

function asRecord(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" ? value as Record<string, any> : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isReason(value: unknown): value is JARVISCompactionReason {
  return value === "manual" || value === "threshold" || value === "overflow";
}

function isRange(value: unknown): value is JARVISSourceRange {
  const range = asRecord(value);
  return Boolean(range && isFiniteNumber(range.fromSeq) && isFiniteNumber(range.toSeq) && range.fromSeq <= range.toSeq);
}

function isTokenDiagnostic(value: unknown): value is JARVISTokenDiagnostic {
  const diagnostic = asRecord(value);
  return Boolean(diagnostic && isFiniteNumber(diagnostic.tokens) && diagnostic.tokens >= 0 && typeof diagnostic.exact === "boolean");
}

function isBudgetDiagnostics(value: unknown): value is JARVISBudgetDiagnostics {
  const diagnostics = asRecord(value);
  const attachments = asRecord(diagnostics?.attachments);
  return Boolean(
    diagnostics && isTokenDiagnostic(diagnostics.before) && isTokenDiagnostic(diagnostics.after) &&
    (diagnostics.attachments === undefined || Boolean(
      attachments && isFiniteNumber(attachments.selectedCount) && attachments.selectedCount >= 0 &&
      isFiniteNumber(attachments.omittedCount) && attachments.omittedCount >= 0 &&
      isFiniteNumber(attachments.tokens) && attachments.tokens >= 0 &&
      (attachments.source === "exact" || attachments.source === "mixed" || attachments.source === "estimated"),
    )),
  );
}

function isAttachment(value: unknown): value is JARVISContextAttachment {
  const attachment = asRecord(value);
  const source = asRecord(attachment?.source);
  const tokens = asRecord(attachment?.tokens);
  return Boolean(
    attachment && attachment.version === 1 && isNonEmptyString(attachment.id) && typeof attachment.kind === "string" &&
    typeof attachment.text === "string" && source && isNonEmptyString(source.identity) && tokens &&
    isFiniteNumber(tokens.tokens) && tokens.tokens >= 0 && typeof tokens.exact === "boolean",
  );
}

function isUsageDiagnostic(value: unknown): value is JARVISUsageDiagnostic {
  const usage = asRecord(value);
  if (!usage || typeof usage.exact !== "boolean") return false;
  return ["inputTokens", "outputTokens", "totalTokens"].every((key) => usage[key] === undefined || isFiniteNumber(usage[key]));
}
