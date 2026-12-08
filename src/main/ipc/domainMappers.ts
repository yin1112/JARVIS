import type { MemoryRecord, MemoryStats } from "../memory/types";
import { parseStoredModelRef } from "../modelConfig/modelRef";
import type { Project, SessionRecord } from "../store/store";
import type { MemoryRecordDto, MemoryStatsDto } from "../../common/contracts/memory";
import type { ProjectDto, SessionDto } from "../../common/contracts/workspace";

export function toProjectDto(project: Project): ProjectDto {
  const parsedModel = parseStoredModelRef(project.defaultModel);
  const defaultModel = parsedModel.kind === "ref" ? parsedModel.ref : undefined;
  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    pinned: project.pinned,
    order: project.order,
    sourceRoots: [...project.sourceRoots],
    showArchivedChildren: project.showArchivedChildren,
    defaultModel,
    defaultThinkingLevel: project.defaultThinkingLevel,
    ui: project.ui ? { ...project.ui } : undefined,
  };
}

export function toSessionDto(session: SessionRecord): SessionDto {
  return {
    id: session.id,
    projectId: session.projectId,
    title: session.title,
    titleState: session.titleState,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    order: session.order,
    ui: session.ui ? { ...session.ui } : undefined,
    branchSource: session.branchSource ? { ...session.branchSource } : undefined,
    archived: session.archived,
  };
}

export { toMemoryRecordDto, toMemoryStatsDto } from "../memory/projection";
