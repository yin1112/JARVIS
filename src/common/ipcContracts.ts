import { Type, type TSchema } from "typebox";
import type { IpcInvokeChannel } from "./ipcChannels";

const ModelRefSchema = Type.Object({ providerId: Type.String({ minLength: 1 }), modelId: Type.String({ minLength: 1 }) });
const ThinkingLevelSchema = Type.Union(["off", "minimal", "low", "medium", "high", "xhigh", "max"].map((value) => Type.Literal(value)));
const ProjectSchema = Type.Object({
  id: Type.String(),
  name: Type.String(),
  createdAt: Type.Number(),
  updatedAt: Type.Number(),
  pinned: Type.Boolean(),
  order: Type.Number(),
  sourceRoots: Type.Optional(Type.Array(Type.String())),
  showArchivedChildren: Type.Optional(Type.Boolean()),
  defaultModel: Type.Optional(ModelRefSchema),
  defaultThinkingLevel: Type.Optional(ThinkingLevelSchema),
  ui: Type.Optional(Type.Object({ activeSessionId: Type.Optional(Type.String()) })),
});
const SessionSchema = Type.Object({
  id: Type.String(),
  projectId: Type.String(),
  title: Type.String(),
  titleState: Type.Optional(Type.Union([Type.Literal("default"), Type.Literal("manual")])),
  createdAt: Type.Number(),
  updatedAt: Type.Number(),
  order: Type.Number(),
  archived: Type.Optional(Type.Boolean()),
});
const NodeSchema = Type.Object({
  id: Type.String(),
  sessionId: Type.String(),
  projectId: Type.String(),
  title: Type.String(),
  titleState: Type.Optional(Type.Union([Type.Literal("default"), Type.Literal("manual")])),
  archived: Type.Optional(Type.Boolean()),
  messages: Type.Array(Type.Unknown()),
});
const MemoryRecordSchema = Type.Object({
  id: Type.String(),
  type: Type.Union(["user", "feedback", "project", "reference"].map((value) => Type.Literal(value))),
  scope: Type.Union([
    Type.Object({ kind: Type.Literal("user") }),
    Type.Object({ kind: Type.Literal("project"), projectId: Type.String({ minLength: 1 }) }),
  ]),
  status: Type.Union(["active", "candidate", "rejected", "archived", "stale", "conflicted"].map((value) => Type.Literal(value))),
  confidence: Type.Number({ minimum: 0, maximum: 1 }),
  description: Type.String(),
  content: Type.String(),
  source: Type.Object({
    trigger: Type.Union(["explicit", "manual", "extracted", "autodream"].map((value) => Type.Literal(value))),
    sessionId: Type.Optional(Type.String()),
    nodeId: Type.Optional(Type.String()),
    excerpt: Type.Optional(Type.String()),
  }),
  createdAt: Type.Number(),
  updatedAt: Type.Number(),
});
const MemoryStatsSchema = Type.Object({
  active: Type.Number(), candidates: Type.Number(), archived: Type.Number(), stale: Type.Number(), conflicted: Type.Number(), issues: Type.Number(),
});

export interface IpcRuntimeContract {
  args: TSchema;
  result: TSchema;
}

const noArgs = Type.Tuple([]);
const ok = Type.Object({ ok: Type.Boolean() });
const optionalMemory = Type.Union([MemoryRecordSchema, Type.Undefined()]);

/** Runtime schemas for the public domain boundary. Unlisted feature channels keep feature-owned validation. */
const EventStreamSchema = Type.Union([Type.Literal("external-agent"), Type.Literal("memory"), Type.Literal("mcp")]);
const EventEnvelopeSchema = Type.Object({ eventId: Type.String(), stream: EventStreamSchema, revision: Type.Number(), occurredAt: Type.Number(), payload: Type.Unknown() });

export const IPC_RUNTIME_CONTRACTS: Partial<Record<IpcInvokeChannel, IpcRuntimeContract>> = {
  "event:snapshot": {
    args: Type.Tuple([Type.Object({ stream: EventStreamSchema, afterRevision: Type.Optional(Type.Number({ minimum: 0 })) })]),
    result: Type.Object({ stream: EventStreamSchema, latestRevision: Type.Number(), truncated: Type.Boolean(), events: Type.Array(EventEnvelopeSchema) }),
  },
  "project:list": { args: noArgs, result: Type.Array(ProjectSchema) },
  "project:create": {
    args: Type.Union([noArgs, Type.Tuple([Type.Union([Type.Undefined(), Type.String(), Type.Object({ name: Type.Optional(Type.String()), sourceRoots: Type.Optional(Type.Array(Type.String())) })])])]),
    result: ProjectSchema,
  },
  "project:rename": { args: Type.Tuple([Type.Object({ id: Type.String(), name: Type.String() })]), result: ok },
  "project:pin": { args: Type.Tuple([Type.Object({ id: Type.String(), pinned: Type.Boolean() })]), result: ok },
  "session:list": { args: Type.Tuple([Type.String()]), result: Type.Array(SessionSchema) },
  "session:create": { args: Type.Tuple([Type.Object({ projectId: Type.String(), title: Type.Optional(Type.String()) })]), result: SessionSchema },
  "node:list": { args: Type.Tuple([Type.String()]), result: Type.Array(NodeSchema) },
  "node:open": { args: Type.Tuple([Type.String()]), result: Type.Array(NodeSchema) },
  "memory:list": {
    args: Type.Union([noArgs, Type.Tuple([Type.Union([Type.Undefined(), Type.Object({ projectId: Type.Optional(Type.String()), includeArchived: Type.Optional(Type.Boolean()) })])])]),
    result: Type.Object({ records: Type.Array(MemoryRecordSchema), issues: Type.Array(Type.Object({ path: Type.String(), message: Type.String() })), stats: MemoryStatsSchema }),
  },
  "memory:stats": { args: noArgs, result: MemoryStatsSchema },
  "memory:remember": { args: Type.Tuple([Type.Unknown()]), result: optionalMemory },
  "memory:edit": { args: Type.Tuple([Type.Object({ id: Type.String(), patch: Type.Unknown() })]), result: optionalMemory },
  "memory:restore": { args: Type.Tuple([Type.String()]), result: optionalMemory },
  "memory:purge": { args: Type.Tuple([Type.String()]), result: optionalMemory },
  "memory:archive": { args: Type.Tuple([Type.Object({ id: Type.String(), reason: Type.Optional(Type.String()) })]), result: optionalMemory },
  "memory:forget": { args: Type.Tuple([Type.Object({ id: Type.String(), reason: Type.Optional(Type.String()) })]), result: optionalMemory },
  "memory:reject": { args: Type.Tuple([Type.Object({ id: Type.String(), reason: Type.Optional(Type.String()) })]), result: optionalMemory },
};
