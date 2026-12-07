import { CheckCircle2, Inbox } from "lucide-react";
import { useMemo } from "react";
import { useWorkspaceStore } from "./store";
import type { SurfaceCtx } from "../surfaces";
import { localizedNodeTitle, localizedSessionTitle } from "../i18n/titleLabels";
import { useI18n } from "../i18n/I18nProvider";

interface PendingItem {
  key: string;
  content: string;
  result?: string;
  updatedAt: number;
  projectId: string;
  projectName: string;
  sessionId: string;
  sessionTitle: string;
  nodeId: string;
  nodeTitle: string;
}

export function PendingPanel({ ctx }: { ctx: SurfaceCtx }) {
  const { t } = useI18n();
  const plansByNodeId = useWorkspaceStore((state) => state.plansByNodeId);
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const sessionsById = useWorkspaceStore((state) => state.sessionsById);
  const projectsById = useWorkspaceStore((state) => state.projectsById);

  const items = useMemo(() => Object.values(plansByNodeId).flatMap((plan) => {
    const node = nodesById[plan.nodeId];
    const session = sessionsById[plan.sessionId];
    const project = projectsById[node?.projectId ?? session?.projectId ?? ""];
    if (!node || !session || !project) return [];
    return plan.todos
      .filter((todo) => todo.status === "completed")
      .map((todo): PendingItem => ({
        key: `${plan.planId}:${todo.id}`,
        content: todo.content,
        result: todo.result,
        updatedAt: plan.updatedAt,
        projectId: project.id,
        projectName: project.name,
        sessionId: session.id,
        sessionTitle: localizedSessionTitle(session.title, t, session.titleState),
        nodeId: node.id,
        nodeTitle: localizedNodeTitle(node.title, t, node.titleState),
      }));
  }).sort((a, b) => b.updatedAt - a.updatedAt), [nodesById, plansByNodeId, projectsById, sessionsById, t]);

  if (items.length === 0) {
    return (
      <div className="surface-empty" data-testid="pending-empty-state">
        <Inbox size={28} />
        <div className="big">{t("pending.emptyTitle")}</div>
        <div className="sub">{t("pending.emptyDescription")}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto h-full w-full max-w-[860px] overflow-auto px-Jarvis-5 py-Jarvis-5" data-testid="pending-panel">
      <div className="mb-Jarvis-4">
        <h1 className="text-[18px] font-semibold text-Jarvis-text">{t("pending.title")}</h1>
        <p className="mt-1 text-[12px] text-Jarvis-muted">{t("pending.description")}</p>
      </div>
      <div className="grid gap-Jarvis-2">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className="flex w-full cursor-pointer items-start gap-Jarvis-3 rounded-Jarvis-md border border-Jarvis-border bg-Jarvis-surface px-Jarvis-4 py-Jarvis-3 text-left hover:bg-Jarvis-surface-2"
            onClick={() => ctx.openPendingNode?.(item.projectId, item.sessionId, item.nodeId)}
          >
            <CheckCircle2 className="mt-[2px] shrink-0 text-Jarvis-accent" size={16} />
            <span className="min-w-0 flex-1">
              <strong className="block text-[13px] font-medium text-Jarvis-text">{item.content}</strong>
              {item.result && <span className="mt-1 block text-[12px] text-Jarvis-muted">{item.result}</span>}
              <span className="mt-2 block truncate text-[11px] text-Jarvis-faint">{item.projectName} · {item.sessionTitle} · {item.nodeTitle}</span>
            </span>
            <span className="shrink-0 text-[11px] text-Jarvis-muted">{t("pending.continue")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
