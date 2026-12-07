import type { ComposerBudgetImage } from "../../common/composerBudget";
import { useMemo } from "react";
import { ListTodo } from "lucide-react";
import type {
  ProjectMeta,
  BranchSource,
  SettingsPayload,
  SessionMeta,
  ExternalAgentEvent,
  ExternalAgentHistorySession,
  ExternalAgentProject,
  ExternalAgentProjectCandidate,
  ExternalAgentSessionDto,
  ExternalAgentTool,
  ExternalModelCatalogSnapshot,
  ExternalModelOption,
} from "./env";
import { IconPlus, IconSettings, IconProject } from "./icons";
import SessionCanvas from "./canvas/SessionCanvas";
import { useTitlebarActions, useTitlebarContext } from "./titlebar/Titlebar";
import { buttonClassName, iconButtonClassName } from "./ui/styles";
import { useI18n, type TranslationKey } from "./i18n/I18nProvider";
import { localizedSessionTitle } from "./i18n/titleLabels";
import { PendingPanel } from "./workspace/PendingPanel";
import { useWorkspaceStore } from "./workspace/store";
import { DEFAULT_SETTINGS_SECTION, SETTINGS_SECTIONS, type SettingsSectionId } from "./settings/settingsNavigation";
import { SettingsShell } from "./settings/SettingsShell";

export interface SurfaceCtx {
  projects: ProjectMeta[];
  sessions: SessionMeta[];
  activeProjectId: string | null;
  activeSessionId: string | null;
  openCreateProject: () => void;
  openPendingNode?: (projectId: string, sessionId: string, nodeId: string) => void;
  createSession: (projectId?: string) => void;
  goSettings: () => void;
  settings: SettingsPayload | null;
  reloadSettings: () => void;
  theme: "light" | "dark";
  activeNodeId?: string | null;
  setActiveNodeId: (nodeId: string | null) => void;
  sessionMode: "chat" | "canvas" | null;
  setSessionMode: (mode: "chat" | "canvas") => void;
  focusMessageSeq?: number | null;
  treeVersion: number;
  bumpTreeVersion: () => void;
  externalAgentSessions?: ExternalAgentSessionDto[];
  externalAgentEvents?: Record<string, ExternalAgentEvent[]>;
  activeExternalAgentId?: string | null;
  setActiveExternalAgentId?: (id: string | null) => void;
  pickExternalAgentDir?: () => Promise<string | undefined>;
  startExternalAgent?: (
    tool: ExternalAgentTool,
    cwd: string,
    model?: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  stopExternalAgent?: (id: string) => Promise<unknown>;
  setExternalAgentModel?: (id: string, model: string) => Promise<{ ok: boolean; message?: string }>;
  listExternalAgentModels?: (
    tool: ExternalAgentTool,
    cwd?: string,
    options?: { forceRefresh?: boolean },
  ) => Promise<{
    ok: boolean;
    models?: ExternalModelOption[];
    snapshot?: ExternalModelCatalogSnapshot;
    message?: string;
  }>;
  cancelExternalAgent?: (id: string) => Promise<unknown>;
  promptExternalAgent?: (id: string, text: string, images?: ComposerBudgetImage[]) => Promise<{ ok: boolean; message?: string }>;
  respondExternalAgentPermission?: (
    id: string,
    requestId: string,
    optionId: string | null,
  ) => Promise<unknown>;
  answerExternalAgentQuestion?: (
    id: string,
    requestId: string,
    answers: Record<string, string[]>,
  ) => Promise<unknown>;
  externalAgentProjects?: ExternalAgentProject[];
  externalAgentHistory?: Record<string, ExternalAgentHistorySession[]>;
  externalAgentHistoryLoading?: Record<string, boolean>;
  discoverExternalProjects?: () => Promise<{
    ok: boolean;
    candidates?: ExternalAgentProjectCandidate[];
    message?: string;
  }>;
  addExternalProjects?: (cwds: string[]) => Promise<{ ok: boolean; message?: string }>;
  removeExternalProject?: (cwd: string) => Promise<{ ok: boolean; message?: string }>;
  loadExternalHistory?: (cwd: string) => Promise<ExternalAgentHistorySession[]>;
  openExternalHistory?: (input: {
    tool: ExternalAgentTool;
    nativeSessionId: string;
    cwd: string;
    title?: string;
  }) => Promise<{ ok: boolean; sessionId?: string; message?: string }>;
  createChatBranch?: (sourceNodeId: string, sourceSeq: number) => void | Promise<void>;
  returnToBranchSource?: (source: BranchSource) => void | Promise<void>;
  settingsSection?: SettingsSectionId;
  setSettingsSection?: (section: SettingsSectionId) => void;
  setSettingsSectionState?: (state: SettingsSectionState | null) => void;
}

export interface SettingsSectionState {
  dirty: boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

export interface Surface {
  id: string;
  label: string;
  translationKey?: TranslationKey;
  icon: (props?: any) => JSX.Element;
  Panel: (p: { ctx: SurfaceCtx }) => JSX.Element;
  badge?: (ctx: SurfaceCtx) => string | number | null;
}

function CreationEmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void | Promise<void>;
}) {
  return (
    <div className="surface-empty" data-testid="creation-empty-state">
      <div className="big">{title}</div>
      <div className="sub">{description}</div>
      <button className={buttonClassName()} onClick={() => void onAction()}>
        <IconPlus /> {actionLabel}
      </button>
    </div>
  );
}

// ---- 会话主面（对话/画布合一；本阶段单节点聊天）----
function ProjectPanel({ ctx }: { ctx: SurfaceCtx }) {
  const { t } = useI18n();
  const project = ctx.projects.find((p) => p.id === ctx.activeProjectId);
  const session = ctx.sessions.find((s) => s.id === ctx.activeSessionId);
  const noKey = ctx.settings && !ctx.settings.hasKey;
  if (!project) {
    const hasProjects = ctx.projects.length > 0;
    return (
      <CreationEmptyState
        title={hasProjects ? t("empty.newProjectTitle") : t("empty.noProjectTitle")}
        description={hasProjects ? t("empty.newProjectDescription") : t("empty.noProjectDescription")}
        actionLabel={t("empty.createProject")}
        onAction={ctx.openCreateProject}
      />
    );
  }
  if (!session) {
    const hasSessions = ctx.sessions.length > 0;
    return (
      <CreationEmptyState
        title={hasSessions ? t("empty.newSessionTitle") : t("empty.noSessionTitle")}
        description={hasSessions ? t("empty.newSessionDescription") : t("empty.noSessionDescription")}
        actionLabel={t("empty.createSession")}
        onAction={() => ctx.createSession()}
      />
    );
  }
  return (
    <SessionCanvas
      key={session.id}
      sessionId={session.id}
      sessionName={localizedSessionTitle(session.title, t, session.titleState)}
      model={ctx.settings?.resolvedModel}
      noKey={Boolean(noKey)}
      goSettings={ctx.goSettings}
      activeNodeId={ctx.activeNodeId}
      onNodeChange={ctx.setActiveNodeId}
      onModeChange={ctx.setSessionMode}
      onTreeChange={ctx.bumpTreeVersion}
      initialMode={ctx.sessionMode}
      branchSource={session.branchSource}
      onCreateChatBranch={ctx.createChatBranch}
      onReturnToBranch={ctx.returnToBranchSource}
      focusMessageSeq={ctx.focusMessageSeq ?? undefined}
    />
  );
}

// ---- 设置主面 ----

export function SettingsPanel({ ctx }: { ctx: SurfaceCtx }) {
  const { t } = useI18n();
  const sectionId = ctx.settingsSection ?? DEFAULT_SETTINGS_SECTION;
  const section = SETTINGS_SECTIONS.find((item) => item.id === sectionId) ?? SETTINGS_SECTIONS.find((item) => item.id === DEFAULT_SETTINGS_SECTION)!;
  const titlebarContext = useMemo(() => ({ title: t(section.labelKey) }), [section.labelKey, t]);
  useTitlebarContext(titlebarContext);
  return <SettingsShell ctx={ctx} />;
}

export const SURFACES: Surface[] = [
  { id: "project", label: "项目", translationKey: "nav.project", icon: IconProject, Panel: ProjectPanel },
  {
    id: "pending",
    label: "待处理",
    translationKey: "nav.pending",
    icon: (props) => <ListTodo {...props} />,
    Panel: PendingPanel,
    badge: () => Object.values(useWorkspaceStore.getState().plansByNodeId).reduce(
      (count, plan) => count + plan.todos.filter((todo) => todo.status === "completed").length,
      0,
    ) || null,
  },
  { id: "settings", label: "设置", translationKey: "nav.settings", icon: IconSettings, Panel: SettingsPanel },
];
