import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, Folder, FolderOpen, ListTodo, PanelTopClose, Pencil, Pin, Settings, Trash2 } from "lucide-react";
import { useShallow } from "zustand/shallow";
import type { CanvasNodeDto, ProjectMeta, SessionMeta, SettingsPayload } from "./env";
import { publishNodeUpdate, subscribeNodeUpdates } from "./canvas/nodeUpdates";
import { IconMoon, IconPlus, IconSun } from "./icons";
import { DEFAULT_ROOT_TITLE, DEFAULT_BRANCH_TITLE } from "../../common/titleDefaults";
import JarvisIconUrl from "../../../build/icon.png";
import { SURFACES, type SurfaceCtx } from "./surfaces";
import { ConfirmDialog, RenameDialog, Tip } from "./ui/dialogs";
import { cn } from "./ui/styles";
import { selectProjects, selectSessionsForProject, useWorkspaceStore } from "./workspace/store";
import { useI18n } from "./i18n/I18nProvider";
import { localizedNodeTitle, localizedSessionTitle } from "./i18n/titleLabels";
import { SettingsNav } from "./settings/SettingsNav";
import { ProjectSettingsDialog } from "./project/ProjectSettingsDialog";

const SIDEBAR_PROJECT_EXPANSION_KEY = "Jarvis:sidebar:expanded-projects";
const SIDEBAR_SESSION_EXPANSION_KEY = "Jarvis:sidebar:expanded-sessions";

function readStoredSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

function writeStoredSet(key: string, value: Set<string>) {
  localStorage.setItem(key, JSON.stringify([...value]));
}

// 由某会话的节点列表推导「起点→新会话」的缩进行（父子关系，深度优先）。
function outlineRows(nodes: CanvasNodeDto[]): Array<{ node: CanvasNodeDto; depth: number }> {
  const byParent = new Map<string | undefined, CanvasNodeDto[]>();
  for (const node of nodes) byParent.set(node.parentId, [...(byParent.get(node.parentId) ?? []), node]);
  const outline: Array<{ node: CanvasNodeDto; depth: number }> = [];
  const walk = (parentId: string | undefined, depth: number) => {
    for (const node of byParent.get(parentId) ?? []) {
      outline.push({ node, depth });
      walk(node.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return outline;
}

function SidebarNodeRow({
  nodeId,
  active,
  title,
  onClick,
  paddingLeft,
  actions,
  archived = false,
  root = false,
}: {
  nodeId: string;
  active: boolean;
  title: string;
  onClick: () => void;
  paddingLeft?: number;
  actions?: ReactNode;
  archived?: boolean;
  root?: boolean;
}) {
  const stateColor = useWorkspaceStore((state) => state.nodesById[nodeId]?.stateColor ?? "idle");
  return (
    <div
      className={`sb-session-row ${root ? "is-root" : "is-child"} ${active ? "active" : ""} ${archived ? "is-archived" : ""}`}
      style={paddingLeft ? { paddingLeft } : undefined}
    >
      <span
        className={`node-state-dot is-${stateColor}`}
        data-testid={stateColor === "running" ? `node-running-${nodeId}` : `node-state-${nodeId}`}
        data-state={stateColor}
        role="status"
        aria-label={`${title} ${stateColor}`}
        title={stateColor}
      />
      <button
        className={`sb-branch sb-root-row ${active ? "active" : ""}`}
        onClick={onClick}
        aria-label={title}
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${archived ? "line-through" : ""}`}>{title}</span>
          <span className="block truncate font-mono text-[9px] leading-3 text-Jarvis-faint" data-testid={`node-id-${nodeId}`} title={nodeId}>
            ID: {nodeId}
          </span>
        </span>
      </button>
      {actions}
    </div>
  );
}

function SidebarSessionRow({
  active,
  expanded,
  session,
  onClick,
  onToggle,
  actions,
  archived = false,
}: {
  active: boolean;
  expanded: boolean;
  session: SessionMeta;
  onClick: () => void;
  onToggle: () => void;
  actions?: ReactNode;
  archived?: boolean;
}) {
  const { t } = useI18n();
  const displayTitle = localizedSessionTitle(session.title, t, session.titleState);
  return (
    <div className={`sb-session-row sb-session-header ${active ? "active" : ""} ${archived ? "is-archived" : ""}`}>
      <button
        className="sb-session-toggle grid h-7 w-5 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 text-Jarvis-faint"
        aria-label={`${expanded ? t("nav.collapse") : t("nav.expand")}${displayTitle}`}
        onClick={onToggle}
      >
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      <button className="sb-session-title min-w-0 flex-1 cursor-pointer overflow-hidden border-0 bg-transparent px-[2px] py-1 text-left text-[11px] text-Jarvis-muted" onClick={onClick} aria-label={displayTitle}>
        <span className={`block truncate ${archived ? "line-through" : ""}`}>{displayTitle}</span>
        <span className="block truncate font-mono text-[9px] leading-3 text-Jarvis-faint" data-testid={`session-id-${session.id}`} title={session.id}>
          ID: {session.id}
        </span>
      </button>
      {actions}
    </div>
  );
}

export default function Sidebar({
  activeSurface,
  setSurface,
  ctx,
  onSelectSession,
  onFocusNode,
  onOpenCreateProject,
  onRenameProject,
  onUpdateProject,
  onPickProjectFolder,
  onDeleteProject,
  onPinProject,
  onSelectProject,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  onRenameNode,
  onDeleteNode,
  theme,
  toggleTheme,
}: {
  activeSurface: string;
  setSurface: (id: string) => void;
  ctx: SurfaceCtx;
  onSelectSession: (id: string) => void | Promise<void>;
  onFocusNode: (sessionId: string, nodeId: string) => void;
  onOpenCreateProject: () => void;
  onRenameProject: (id: string, name: string) => void;
  onUpdateProject?: (id: string, input: { name: string; sourceRoots: string[]; showArchivedChildren: boolean; defaultModel?: { providerId: string; modelId: string }; defaultThinkingLevel?: import("./env").ThinkingLevel }) => void | Promise<void>;
  onPickProjectFolder?: () => Promise<string | undefined>;
  onDeleteProject: (id: string) => void;
  onPinProject: (id: string, pinned: boolean) => void;
  onSelectProject?: (id: string) => void;
  onCreateSession?: (projectId?: string) => void;
  onRenameSession?: (id: string, title: string) => void;
  onDeleteSession?: (id: string) => void;
  onRenameNode?: (id: string, title: string) => void;
  onDeleteNode?: (id: string) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  settings?: SettingsPayload | null;
}) {
  const { t } = useI18n();
  const displaySessionTitle = (session: SessionMeta) => localizedSessionTitle(session.title, t, session.titleState);
  const [renaming, setRenaming] = useState<ProjectMeta | null>(null);
  const [configuring, setConfiguring] = useState<ProjectMeta | null>(null);
  const [deleting, setDeleting] = useState<ProjectMeta | null>(null);
  const [renamingSession, setRenamingSession] = useState<SessionMeta | null>(null);
  const [deletingSession, setDeletingSession] = useState<SessionMeta | null>(null);
  const [renamingNode, setRenamingNode] = useState<CanvasNodeDto | null>(null);
  const [deletingNode, setDeletingNode] = useState<CanvasNodeDto | null>(null);
  const [projectExpanded, setProjectExpanded] = useState<Set<string>>(() => readStoredSet(SIDEBAR_PROJECT_EXPANSION_KEY));
  const [sessionExpanded, setSessionExpanded] = useState<Set<string>>(() => readStoredSet(SIDEBAR_SESSION_EXPANSION_KEY));
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["agent:claude", "agent:codex"]));
  const projects = useWorkspaceStore(useShallow(selectProjects));
  const sessionsById = useWorkspaceStore((state) => state.sessionsById);
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const sessionIdsByProjectId = useWorkspaceStore((state) => state.sessionIdsByProjectId);
  const nodeIdsBySessionId = useWorkspaceStore((state) => state.nodeIdsBySessionId);

  useEffect(() => subscribeNodeUpdates((update) => {
    useWorkspaceStore.getState().patchNode(update.id, {
      ...(update.title !== undefined ? { title: update.title } : {}),
      ...(update.stateColor !== undefined ? { stateColor: update.stateColor } : {}),
      ...(update.archived !== undefined ? { archived: update.archived } : {}),
    });
  }), []);

  // 活跃 Project / Session 自动展开（切到它时把层级打开）
  useEffect(() => {
    if (ctx.activeProjectId) {
      setProjectExpanded((prev) => (prev.has(ctx.activeProjectId!) ? prev : new Set(prev).add(ctx.activeProjectId!)));
    }
    if (ctx.activeSessionId) {
      setSessionExpanded((prev) => (prev.has(ctx.activeSessionId!) ? prev : new Set(prev).add(ctx.activeSessionId!)));
    }
  }, [ctx.activeProjectId, ctx.activeSessionId]);

  useEffect(() => {
    // On first mount the store is populated by the boundary bridge below. Do not
    // discard persisted expansion before that first hydration finishes.
    const validProjects = new Set([...projects, ...ctx.projects].map((project) => project.id));
    const validSessions = new Set([...Object.keys(sessionsById), ...ctx.sessions.map((session) => session.id)]);
    setProjectExpanded((prev) => new Set([...prev].filter((id) => validProjects.has(id))));
    setSessionExpanded((prev) => new Set([...prev].filter((id) => validSessions.has(id))));
  }, [projects, sessionsById]);

  useEffect(() => writeStoredSet(SIDEBAR_PROJECT_EXPANSION_KEY, projectExpanded), [projectExpanded]);
  useEffect(() => writeStoredSet(SIDEBAR_SESSION_EXPANSION_KEY, sessionExpanded), [sessionExpanded]);

  // App owns hydration. This only supports an entirely empty first mount (such
  // as an isolated preview); it must never overwrite already-normalized data
  // with a transient ctx snapshot during Project/Session navigation.
  useEffect(() => {
    const store = useWorkspaceStore.getState();
    const currentProjects = selectProjects(store);
    if (currentProjects.length === 0 && ctx.projects.length > 0) {
      store.hydrateProjects(ctx.projects);
    }
    if (ctx.activeProjectId && ctx.sessions.every((session) => session.projectId === ctx.activeProjectId)) {
      const currentSessions = selectSessionsForProject(store, ctx.activeProjectId);
      if (currentSessions.length === 0 && ctx.sessions.length > 0) {
        store.hydrateSessions(ctx.activeProjectId, ctx.sessions);
      }
    }
  }, [ctx.projects, ctx.sessions, ctx.activeProjectId]);

  useEffect(() => {
    if (!window.api?.sessions || activeSurface !== "project") return;
    let alive = true;
    Promise.all(projects.map((project) => window.api!.sessions.list(project.id).then((sessions) => [project.id, sessions] as const))).then((entries) => {
      if (!alive || entries.length === 0) return;
      const store = useWorkspaceStore.getState();
      for (const [projectId, sessions] of entries) store.hydrateSessions(projectId, sessions);
    });
    return () => {
      alive = false;
    };
  }, [activeSurface, projects, ctx.treeVersion]);

  // 会话树是共享实体数据：提前加载每个 Session 的节点，展开时不再临时创建另一份缓存。
  useEffect(() => {
    if (!window.api || activeSurface !== "project") return;
    let alive = true;
    const ids = Object.values(sessionIdsByProjectId).flat();
    Promise.all(
      ids.map((id) => window.api!.canvas.list(id).then((nodes) => [id, nodes] as const)),
    ).then((entries) => {
      if (!alive) return;
      const store = useWorkspaceStore.getState();
      for (const [sessionId, nodes] of entries) store.hydrateNodes(sessionId, nodes);
    });
    return () => {
      alive = false;
    };
  }, [sessionIdsByProjectId, activeSurface, ctx.treeVersion]);

  const toggleExpand = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleProject = useCallback((id: string) => {
    setProjectExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSession = useCallback((id: string) => {
    setSessionExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const focusNode = useCallback((sessionId: string, nodeId: string) => {
    const store = useWorkspaceStore.getState();
    const stateColor = store.nodesById[nodeId]?.stateColor;
    // Clicking acknowledges terminal attention states, but must not overwrite
    // a live turn's running/approval state in either the store or persistence.
    if (stateColor !== "running" && stateColor !== "awaiting_approval") {
      store.patchNode(nodeId, { stateColor: "idle" });
      publishNodeUpdate({ id: nodeId, sessionId, stateColor: "idle" });
      void window.api?.canvas?.update?.(nodeId, { stateColor: "idle" });
    }
    const session = store.sessionsById[sessionId];
    if (session) {
      if (session.projectId !== ctx.activeProjectId) onSelectProject?.(session.projectId);
      setProjectExpanded((prev) => new Set(prev).add(session.projectId));
      setSessionExpanded((prev) => new Set(prev).add(sessionId));
    }
    ctx.setActiveNodeId(nodeId);
    onFocusNode(sessionId, nodeId);
  }, [ctx.activeProjectId, ctx.setActiveNodeId, onFocusNode, onSelectProject]);


  const createSessionForProject = useCallback((projectId: string) => {
    onCreateSession?.(projectId);
  }, [onCreateSession]);

  const renderProject = (w: ProjectMeta) => {
    const isProjectExpanded = projectExpanded.has(w.id);
    const projectSessions = (sessionIdsByProjectId[w.id] ?? [])
      .flatMap((id) => sessionsById[id] ? [sessionsById[id]] : [])
      .filter((session) => w.showArchivedChildren || !session.archived);
    const isProjectSelected = ctx.activeProjectId === w.id && !ctx.activeSessionId && !ctx.activeNodeId;
    return (
      <Fragment key={w.id}>
        <div
          className={cn(
            "sb-project relative flex min-h-[38px] w-full min-w-0 items-center gap-[7px] rounded-Jarvis-sm px-[9px] py-[6px] text-[12.5px] text-Jarvis-muted",
            "cursor-pointer hover:bg-Jarvis-text/6 hover:text-Jarvis-text",
            isProjectSelected && "active bg-Jarvis-text/9 text-Jarvis-text",
          )}
          onClick={() => {
            toggleProject(w.id);
          }}
        >
          <span className="sb-project-chev" aria-hidden="true">
            {isProjectExpanded ? <FolderOpen size={15} /> : <Folder size={15} />}
          </span>
          <span className="project-name">
            {w.name}
            {w.sourceRoots?.[0] && <small>{w.sourceRoots[0]}</small>}
          </span>
          <span className="project-actions">
            <Tip label={t("nav.newRoot")}>
              <button
                className="grid size-6 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text"
                aria-label={t("nav.newRoot")}
                onClick={(e) => {
                  e.stopPropagation();
                  createSessionForProject(w.id);
                }}
              >
                <IconPlus />
              </button>
            </Tip>
            <Tip label={w.pinned ? t("nav.unpin") : t("nav.pin")}>
              <button
                className="grid size-6 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text"
                aria-label={w.pinned ? t("nav.unpin") : t("nav.pin")}
                onClick={(e) => {
                  e.stopPropagation();
                  onPinProject(w.id, !w.pinned);
                }}
              >
                <Pin size={13} fill={w.pinned ? "currentColor" : "none"} />
              </button>
            </Tip>
            <Tip label={t("projectSettings.action")}>
              <button
                className="grid size-6 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text"
                aria-label={t("projectSettings.action")}
                onClick={(e) => {
                  e.stopPropagation();
                  setConfiguring(w);
                }}
              >
                <Settings size={13} />
              </button>
            </Tip>
            <Tip label={t("nav.rename")}>
              <button
                className="grid size-6 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text"
                aria-label={t("nav.rename")}
                onClick={(e) => {
                  e.stopPropagation();
                  setRenaming(w);
                }}
              >
                <Pencil size={13} />
              </button>
            </Tip>
            <Tip label={t("nav.delete")}>
              <button
                className="grid size-6 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text"
                aria-label={t("nav.delete")}
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleting(w);
                }}
              >
                <Trash2 size={13} />
              </button>
            </Tip>
          </span>
        </div>
        <div className={`sb-collapse ${isProjectExpanded ? "open" : ""}`} aria-hidden={!isProjectExpanded}>
          <div className="sb-collapse-inner sb-project-children">
            {ctx.activeProjectId === w.id && projectSessions.length === 0 && (
              <div className="sb-hint px-[9px] pb-[6px] pt-[2px] text-[11px] text-Jarvis-faint">{t("nav.sessionCanvasHint")}</div>
            )}
            {projectSessions.map((session) => {
              const rows = outlineRows((nodeIdsBySessionId[session.id] ?? [])
                .flatMap((id) => nodesById[id] ? [nodesById[id]] : []));
              const activeNodeId = ctx.activeNodeId;
              return (
                <Fragment key={session.id}>
                  <SidebarSessionRow
                    active={ctx.activeSessionId === session.id && !activeNodeId}
                    expanded={sessionExpanded.has(session.id)}
                    session={session}
                    archived={session.archived}
                    onToggle={() => toggleSession(session.id)}
                    onClick={() => toggleSession(session.id)}
                    actions={(
                      <span className="session-actions">
                        <Tip label={session.archived ? t("nav.unarchive") : t("nav.archive")}><button aria-label={`${session.archived ? t("nav.unarchive") : t("nav.archive")}${displaySessionTitle(session)}`} onClick={async (event) => {
                          event.stopPropagation();
                          const archived = !session.archived;
                          const result = await window.api?.sessions.archive(session.id, archived);
                          if (window.api && !result?.ok) return;
                          const sessions = await window.api?.sessions.list(session.projectId);
                          if (sessions) useWorkspaceStore.getState().hydrateSessions(session.projectId, sessions);
                        }}>{session.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}</button></Tip>
                        <Tip label={t("nav.rename")}><button aria-label={`${t("nav.rename")}${displaySessionTitle(session)}`} onClick={() => setRenamingSession(session)}><Pencil size={13} /></button></Tip>
                        <Tip label={t("nav.delete")}><button aria-label={`${t("nav.delete")}${displaySessionTitle(session)}`} onClick={() => setDeletingSession(session)}><Trash2 size={13} /></button></Tip>
                      </span>
                    )}
                  />
                  <div className={`sb-collapse ${sessionExpanded.has(session.id) ? "open" : ""}`} aria-hidden={!sessionExpanded.has(session.id)}>
                    <div className="sb-collapse-inner sb-outline">
                      {rows.map(({ node, depth }) => (
                        <SidebarNodeRow
                          key={node.id}
                          nodeId={node.id}
                          root={depth === 0}
                          active={ctx.activeSessionId === session.id && activeNodeId === node.id}
                          title={localizedNodeTitle(node.title || (depth === 0 ? DEFAULT_ROOT_TITLE : DEFAULT_BRANCH_TITLE), t, node.titleState)}
                          archived={node.archived}
                          paddingLeft={depth === 0 ? 16 : 28 + (depth - 1) * 12}
                          onClick={() => focusNode(session.id, node.id)}
                          actions={(
                            <span className="session-actions">
                              {depth > 0 && <Tip label={node.archived ? t("nav.unarchive") : t("nav.archive")}><button aria-label={`${node.archived ? t("nav.unarchive") : t("nav.archive")}${localizedNodeTitle(node.title, t, node.titleState)}`} onClick={async () => {
                                const archived = !node.archived;
                                const updated = await window.api?.canvas.update(node.id, { archived });
                                if (window.api && !updated?.ok) return;
                                useWorkspaceStore.getState().patchNode(node.id, { archived });
                                publishNodeUpdate({ id: node.id, sessionId: node.sessionId, archived });
                              }}>{node.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}</button></Tip>}
                              <Tip label={t("nav.rename")}><button aria-label={`${t("nav.rename")}${t("nav.branch")}`} onClick={() => setRenamingNode(node)}><Pencil size={13} /></button></Tip>
                              <Tip label={t("nav.delete")}><button aria-label={`${t("nav.delete")}${t("nav.branch")}`} onClick={() => setDeletingNode(node)}><Trash2 size={13} /></button></Tip>
                            </span>
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      </Fragment>
    );
  };

  const pinnedProjects = projects.filter((project) => project.pinned);
  const regularProjects = projects.filter((project) => !project.pinned);
  const pendingNodes = useMemo(() => projects.flatMap((project) =>
    (sessionIdsByProjectId[project.id] ?? []).flatMap((sessionId) => {
      const session = sessionsById[sessionId];
      if (!session || session.archived) return [];
      const sessionNodes = (nodeIdsBySessionId[sessionId] ?? []).flatMap((nodeId) =>
        nodesById[nodeId] ? [nodesById[nodeId]] : []);
      const byId = new Map(sessionNodes.map((node) => [node.id, node]));
      return sessionNodes.flatMap((node) => {
        if (!node.parentId || node.archived) return [];
        let ancestor = byId.get(node.parentId);
        while (ancestor) {
          if (ancestor.archived) return [];
          ancestor = ancestor.parentId ? byId.get(ancestor.parentId) : undefined;
        }
        return [{ project, session, node }];
      });
    }),
  ), [nodeIdsBySessionId, nodesById, projects, sessionIdsByProjectId, sessionsById]);
  const collapseProjectsButton = (projects: ProjectMeta[], label: string) => {
    const projectIds = new Set(projects.map((project) => project.id));
    return (
      <Tip label={t("nav.collapseGroup", { label })}>
      <button
        className="sb-section-toggle grid size-5 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text [&>svg]:h-[15px] [&>svg]:w-[15px] [&>svg]:stroke-[1.5]"
        aria-label={t("nav.collapseGroup", { label })}
        onClick={() => {
          setProjectExpanded((current) => new Set([...current].filter((id) => !projectIds.has(id))));
        }}
      >
        <PanelTopClose size={15} strokeWidth={1.5} />
      </button>
    </Tip>
    );
  };

  return (
    <div className="sidebar flex h-full min-w-0 flex-1 flex-col gap-[2px] overflow-hidden px-[10px] pb-[10px] pt-[6px]">
      <div className="sb-head flex flex-none items-center gap-[9px] px-Jarvis-2 pb-Jarvis-3 pt-Jarvis-2">
        <span className="sb-mark grid size-7 flex-none place-items-center overflow-hidden rounded-Jarvis-md border border-Jarvis-border bg-Jarvis-surface/80">
          <img className="block size-[23px] object-contain" src={JarvisIconUrl} alt="JARVIS" draggable={false} />
        </span>
        <span className="sb-word text-[13.5px] font-semibold">
          JARVIS<small className="ml-[5px] text-[11px] font-normal text-Jarvis-faint">{t("nav.brandTagline")}</small>
        </span>
        <Tip label={t("nav.toggleTheme")}>
          <button className="theme-toggle ml-auto grid size-[26px] flex-none cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-faint hover:bg-Jarvis-text/8 hover:text-Jarvis-text" onClick={toggleTheme}>
            {theme === "light" ? <IconMoon /> : <IconSun />}
          </button>
        </Tip>
      </div>

      {SURFACES.map((s) => {
        const badge = s.badge?.(ctx);
        return (
          <div
            key={s.id}
            className={cn(
              "sb-item flex cursor-pointer select-none items-center gap-Jarvis-2 rounded-Jarvis-sm px-[9px] py-[7px] text-[12.5px] text-Jarvis-muted hover:bg-Jarvis-text/6 hover:text-Jarvis-text [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:stroke-current",
              activeSurface === s.id && "active bg-Jarvis-text/8 font-medium text-Jarvis-text",
            )}
            onClick={() => setSurface(s.id)}
          >
            <s.icon />
            {s.translationKey ? t(s.translationKey) : s.label}
            {badge != null && <span className="badge-num ml-auto font-Jarvis-mono text-[10px] text-Jarvis-accent">{badge}</span>}
          </div>
        );
      })}

      {activeSurface === "project" && (
        <div className="sb-tree-scroll min-h-0 min-w-0 w-full flex-1 overflow-auto pb-Jarvis-2" data-testid="project-tree-scroll">
          <div className="sb-label flex items-center px-[9px] pb-2 pt-Jarvis-4 text-[12.5px] font-semibold text-Jarvis-faint">
            <ListTodo className="mr-Jarvis-2 size-[14px]" />
            {t("nav.pending")}
            <span className="ml-auto font-Jarvis-mono text-[10px] font-normal text-Jarvis-muted">{pendingNodes.length}</span>
          </div>
          <div className="grid gap-[2px]" data-testid="pending-conversations">
            {pendingNodes.map(({ project, session, node }) => {
              const nodeTitle = localizedNodeTitle(node.title || DEFAULT_BRANCH_TITLE, t, node.titleState);
              const sessionTitle = localizedSessionTitle(session.title, t, session.titleState);
              return (
                <button
                  key={node.id}
                  type="button"
                  className={cn(
                    "flex min-h-[34px] w-full cursor-pointer items-center gap-Jarvis-2 rounded-Jarvis-sm border-0 bg-transparent px-[9px] py-[5px] text-left text-[11px] text-Jarvis-muted hover:bg-Jarvis-text/6 hover:text-Jarvis-text",
                    ctx.activeNodeId === node.id && "bg-Jarvis-text/8 text-Jarvis-text",
                  )}
                  aria-label={`${t("nav.pending")}：${project.name} · ${sessionTitle} · ${nodeTitle}`}
                  data-testid={`pending-node-${node.id}`}
                  onClick={() => focusNode(session.id, node.id)}
                >
                  <span className={`node-state-dot is-${node.stateColor ?? "idle"}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{project.name} · {sessionTitle} · {nodeTitle}</span>
                </button>
              );
            })}
          </div>
          {pinnedProjects.length > 0 && (
            <>
              <div className="sb-label flex items-center px-[9px] pb-2 pt-Jarvis-4 text-[12.5px] font-semibold text-Jarvis-faint">
                {t("nav.pinned")}
                <span className="sb-section-actions ml-auto inline-flex items-center gap-Jarvis-1">
                  {collapseProjectsButton(pinnedProjects, t("nav.pinned"))}
                </span>
              </div>
              {pinnedProjects.map(renderProject)}
            </>
          )}
          <div className="sb-label flex items-center px-[9px] pb-2 pt-Jarvis-4 text-[12.5px] font-semibold text-Jarvis-faint">
            {t("nav.regularProjects")}
            <span className="sb-section-actions ml-auto inline-flex items-center gap-Jarvis-1">
              {collapseProjectsButton(regularProjects, t("nav.regularProjects"))}
              <Tip label={t("nav.newProject")}>
                <button className="sb-add ml-0 grid size-5 cursor-pointer place-items-center rounded-Jarvis-sm border-0 bg-transparent p-0 text-Jarvis-muted hover:bg-Jarvis-text/8 hover:text-Jarvis-text [&>svg]:h-4 [&>svg]:w-4" aria-label={t("nav.newProject")} onClick={onOpenCreateProject}>
                  <IconPlus size={16} strokeWidth={1.5} />
                </button>
              </Tip>
            </span>
          </div>
          {projects.length === 0 && <div className="sb-hint px-[9px] pb-[6px] pt-[2px] text-[11px] text-Jarvis-faint">{t("nav.noProjects")}</div>}
          {regularProjects.map(renderProject)}
        </div>
      )}


      {activeSurface === "settings" && ctx.setSettingsSection && (
        <SettingsNav value={ctx.settingsSection} onValueChange={ctx.setSettingsSection} />
      )}

      <ProjectSettingsDialog
        project={configuring}
        settings={ctx.settings}
        onOpenChange={(open) => !open && setConfiguring(null)}
        onPickFolder={onPickProjectFolder ?? (async () => undefined)}
        onSubmit={onUpdateProject ?? (() => undefined)}
      />
      <RenameDialog
        open={!!renaming}
        onOpenChange={(o) => !o && setRenaming(null)}
        title={`${t("nav.rename")}${t("nav.project")}`}
        initial={renaming?.name ?? ""}
        onSubmit={(name) => renaming && onRenameProject(renaming.id, name)}
      />
      <RenameDialog
        open={!!renamingSession}
        onOpenChange={(o) => !o && setRenamingSession(null)}
        title={`${t("nav.rename")}${t("nav.newSession")}`}
        initial={renamingSession?.title ?? ""}
        onSubmit={(name) => renamingSession && onRenameSession?.(renamingSession.id, name)}
      />
      <RenameDialog
        open={!!renamingNode}
        onOpenChange={(o) => !o && setRenamingNode(null)}
        title={`${t("nav.rename")}${t("nav.branch")}`}
        initial={renamingNode?.title ?? ""}
        onSubmit={(name) => renamingNode && onRenameNode?.(renamingNode.id, name)}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("nav.deleteProjectTitle", { name: deleting?.name ?? "" })}
        description={t("nav.deleteIrreversible")}
        onConfirm={() => {
          if (deleting) onDeleteProject(deleting.id);
          setDeleting(null);
        }}
      />
      <ConfirmDialog
        open={!!deletingSession}
        onOpenChange={(o) => !o && setDeletingSession(null)}
        title={t("nav.deleteSessionTitle", { name: deletingSession ? displaySessionTitle(deletingSession) : "" })}
        description={t("nav.deleteIrreversible")}
        onConfirm={() => {
          if (deletingSession) onDeleteSession?.(deletingSession.id);
          setDeletingSession(null);
        }}
      />
      <ConfirmDialog
        open={!!deletingNode}
        onOpenChange={(o) => !o && setDeletingNode(null)}
        title={t("nav.deleteBranchTitle", { name: deletingNode?.title ?? "" })}
        description={t("nav.deleteBranchDesc")}
        onConfirm={() => {
          if (deletingNode) onDeleteNode?.(deletingNode.id);
          setDeletingNode(null);
        }}
      />
    </div>
  );
}
