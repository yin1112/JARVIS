export type ThinkingLevelDto = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelRefDto {
  providerId: string;
  modelId: string;
}

export interface ProjectDto {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  order: number;
  sourceRoots?: string[];
  showArchivedChildren?: boolean;
  defaultModel?: ModelRefDto;
  defaultThinkingLevel?: ThinkingLevelDto;
  ui?: { activeSessionId?: string };
}

export interface BranchSourceDto {
  projectId: string;
  sessionId: string;
  nodeId: string;
  messageSeq: number;
}

export interface SessionDto {
  id: string;
  projectId: string;
  title: string;
  titleState?: "default" | "manual";
  createdAt: number;
  updatedAt: number;
  order: number;
  ui?: { activeNodeId?: string; mode?: "chat" | "canvas" };
  branchSource?: BranchSourceDto;
  archived?: boolean;
}
