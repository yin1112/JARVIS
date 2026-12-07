export type ApprovalScope = "once" | "node-session" | "persistent";

export type ApprovalCapability =
  | "read"
  | "write"
  | "delete"
  | "network"
  | "external-mutation"
  | "mcp"
  | "permission-escalation"
  | "command";

export type ApprovalRisk = "low" | "elevated" | "high";
export type ApprovalSandboxMode = "read-only" | "workspace-write" | "danger-full-access";
export type ApprovalPolicy = "untrusted" | "on-request" | "never";
export type ApprovalReviewer = "user" | "auto-review";

export interface ApprovalDecision {
  requestId: string;
  nodeId: string;
  turnId: string;
  toolCallId: string;
  toolName: string;
  capability?: ApprovalCapability;
  normalizedTarget?: string;
  action: "allow" | "deny";
  scope?: ApprovalScope;
}

export interface ApprovalRequest {
  requestId: string;
  nodeId: string;
  turnId: string;
  toolCallId: string;
  toolName: string;
  capability?: ApprovalCapability;
  risk?: ApprovalRisk;
  target: string;
  normalizedTarget?: string;
  reason?: string;
  sandboxMode?: ApprovalSandboxMode;
  approvalPolicy?: ApprovalPolicy;
  reviewer?: ApprovalReviewer;
  preview: { title: string; description?: string; args?: unknown };
  defaultScope: ApprovalScope;
  createdAt: number;
  expiresAt: number;
  revision: number;
}

export type ApprovalCenterEvent =
  | { type: "upsert"; request: ApprovalRequest }
  | { type: "remove"; requestId: string; revision: number };

export interface ApprovalDecisionResult {
  ok: boolean;
  reason?: "not_found" | "stale" | "mismatch";
}
