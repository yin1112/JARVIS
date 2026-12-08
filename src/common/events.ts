export type RevisionedEventStream = "external-agent" | "memory" | "mcp";

export interface RevisionedEventEnvelope<T = unknown> {
  eventId: string;
  stream: RevisionedEventStream;
  revision: number;
  occurredAt: number;
  payload: T;
}

export interface EventSnapshotRequest {
  stream: RevisionedEventStream;
  afterRevision?: number;
}

export interface EventSnapshotDto<T = unknown> {
  stream: RevisionedEventStream;
  latestRevision: number;
  truncated: boolean;
  events: RevisionedEventEnvelope<T>[];
}

export function isRevisionedEventEnvelope(value: unknown): value is RevisionedEventEnvelope {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.eventId === "string"
    && (item.stream === "external-agent" || item.stream === "memory" || item.stream === "mcp")
    && typeof item.revision === "number"
    && Number.isSafeInteger(item.revision)
    && item.revision > 0
    && typeof item.occurredAt === "number"
    && "payload" in item;
}
