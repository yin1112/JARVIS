import { Check, Circle, CircleAlert, ChevronDown, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { TodoPlanSnapshot } from "../env";
import { useI18n } from "../i18n/I18nProvider";
import { Disclosure } from "../ui/Disclosure";

const itemClasses = {
  completed: "text-Jarvis-faint line-through",
  in_progress: "text-Jarvis-text font-semibold",
  blocked: "text-Jarvis-muted",
  pending: "text-Jarvis-muted",
} as const;

const statusClasses = {
  completed: "text-Jarvis-ok",
  in_progress: "text-Jarvis-accent",
  blocked: "text-Jarvis-err",
  pending: "text-Jarvis-faint",
} as const;

export function TodoProgressPanel({ plan }: {
  plan?: Pick<TodoPlanSnapshot, "planId" | "todos"> & Partial<Pick<TodoPlanSnapshot, "status">>;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(true);
  useEffect(() => { setExpanded(true); }, [plan?.planId]);
  if (!plan || plan.status === "cleared") {
    return <div className="todo-progress-panel todo-progress-panel--empty pointer-events-none h-0 w-full border-0 opacity-0" aria-hidden="true" />;
  }
  const completed = plan.todos.filter((todo) => todo.status === "completed").length;
  const icon = (status: keyof typeof statusClasses) => {
    const className = `inline-flex shrink-0 ${statusClasses[status]}`;
    if (status === "completed") return <Check className={className} size={13} />;
    if (status === "in_progress") return <LoaderCircle className={`${className} animate-spin motion-reduce:animate-none`} size={13} />;
    if (status === "blocked") return <CircleAlert className={className} size={13} />;
    return <Circle className={className} size={13} />;
  };
  return (
    <Disclosure
      open={expanded}
      onOpenChange={setExpanded}
      className="todo-progress-panel group box-border w-full overflow-hidden rounded-Jarvis-md border border-Jarvis-border bg-Jarvis-surface transition-[border-color] duration-150 ease-Jarvis"
      rootProps={{ role: "region", "aria-label": t("plan.label") }}
      contentClassName="todo-progress-content overflow-hidden"
      trigger={
        <button
          className="todo-progress-header flex min-h-[38px] w-full cursor-pointer items-center gap-Jarvis-2 border-0 bg-transparent px-[10px] py-[7px] text-left font-[inherit] text-Jarvis-muted hover:bg-Jarvis-surface-2 active:bg-Jarvis-surface-2 focus-visible:outline-2 focus-visible:outline-Jarvis-accent focus-visible:outline-offset-[-2px]"
          type="button"
          aria-label={t("plan.toggle")}
        >
          <span className="todo-progress-title font-Jarvis-mono text-[10px] font-semibold leading-none tracking-[0.08em] text-Jarvis-text">PLAN</span>
          <span className="todo-progress-count font-Jarvis-mono text-[10px] leading-none text-Jarvis-faint">{completed} / {plan.todos.length}</span>
          <ChevronDown className="todo-progress-chevron ml-auto transition-transform duration-[240ms] ease-[cubic-bezier(0.2,0,0,1)] group-data-[state=closed]:-rotate-90" size={14} aria-hidden="true" />
        </button>
      }
    >
      <div className="todo-progress-clip max-h-[360px] overflow-hidden opacity-100 transition-[max-height,opacity] duration-[240ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none group-data-[state=closed]:max-h-0 group-data-[state=closed]:opacity-0">
        <div className="todo-progress-list max-h-[180px] min-h-0 overflow-y-auto px-[10px] pb-[9px]" role="list" aria-live="polite">
          {plan.todos.map((todo) => (
            <div className={`todo-progress-item flex items-start gap-Jarvis-2 py-[3px] text-[11px] leading-[1.35] ${itemClasses[todo.status]}`} role="listitem" key={todo.id}>
              <span className="todo-progress-status inline-flex shrink-0 text-Jarvis-faint" aria-hidden="true">{icon(todo.status)}</span>
              <span className="todo-progress-item-text min-w-0 break-words [overflow-wrap:anywhere]">{todo.content}</span>
            </div>
          ))}
        </div>
      </div>
    </Disclosure>
  );
}
