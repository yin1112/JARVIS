export type MemoryTypeDto = "user" | "feedback" | "project" | "reference";
export type MemoryStatusDto = "active" | "candidate" | "rejected" | "archived" | "stale" | "conflicted";
export type MemoryTriggerDto = "explicit" | "manual" | "extracted" | "autodream";
export type MemoryScopeDto = { kind: "user" } | { kind: "project"; projectId: string };

export interface MemorySourceDto {
  trigger: MemoryTriggerDto;
  sessionId?: string;
  nodeId?: string;
  excerpt?: string;
}

/** Stable renderer-safe projection. Storage paths and dedupe keys stay in main. */
export interface MemoryRecordDto {
  id: string;
  type: MemoryTypeDto;
  scope: MemoryScopeDto;
  status: MemoryStatusDto;
  confidence: number;
  description: string;
  content: string;
  source: MemorySourceDto;
  createdAt: number;
  updatedAt: number;
  lastConfirmedAt?: number;
  supersedes?: string[];
  archivedReason?: string;
}

export interface MemoryStatsDto {
  active: number;
  candidates: number;
  archived: number;
  stale: number;
  conflicted: number;
  issues: number;
}

export interface MemoryIssueDto {
  path: string;
  message: string;
}

export interface MemoryListDto {
  records: MemoryRecordDto[];
  issues: MemoryIssueDto[];
  stats: MemoryStatsDto;
}

export interface MemoryWriteDto {
  id?: string;
  type: MemoryTypeDto;
  scope: MemoryScopeDto;
  description: string;
  content: string;
  confidence?: number;
  source?: Partial<MemorySourceDto> & Pick<MemorySourceDto, "trigger">;
  lastConfirmedAt?: number;
  supersedes?: string[];
  dedupeKey?: string;
}
