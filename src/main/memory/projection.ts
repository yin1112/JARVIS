import type { MemoryRecordDto, MemoryStatsDto } from "../../common/contracts/memory";
import type { MemoryRecord, MemoryStats } from "./types";

export function toMemoryRecordDto(record: MemoryRecord): MemoryRecordDto {
  return {
    id: record.id,
    type: record.type,
    scope: record.scope.kind === "project" ? { ...record.scope } : { kind: "user" },
    status: record.status,
    confidence: record.confidence,
    description: record.description,
    content: record.content,
    source: { ...record.source },
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastConfirmedAt: record.lastConfirmedAt,
    supersedes: record.supersedes ? [...record.supersedes] : undefined,
    archivedReason: record.archivedReason,
  };
}

export function toMemoryStatsDto(stats: MemoryStats): MemoryStatsDto {
  return { ...stats };
}
