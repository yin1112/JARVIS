import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Streamdown, defaultComponents, defaultUrlTransform } from "streamdown";
import { createMathPlugin } from "@streamdown/math";
import { code } from "@streamdown/code";
import remarkGfm from "remark-gfm";

import { BookOpen, Brain, Check, ChevronDown, ChevronUp, Copy, FileText, FolderOpen, Pencil, RefreshCcw } from "lucide-react";
import type { FileArtifactRef } from "../../../common/fileArtifacts";
import { artifactIdFromLink, artifactLink } from "../../../common/fileArtifacts";
import type { FileMentionRef } from "../../../common/fileMentions";
import type { LiveTurnContentPart } from "../../../common/liveTurns";
import { textFromMessageParts, type JarvisMessagePart, type ReasoningMessagePart, type TextMessagePart } from "../../../common/messageParts";
import type { SelectionContextNote } from "../../../common/selectionContext";
import type { NodeMsg } from "../env";
import { IconSplit } from "../icons";
import { MessageBranchDialog, type MessageBranchMode } from "../canvas/MessageBranchDialog";
import { buttonClassName, cn, fieldClassName } from "../ui/styles";

import { useI18n } from "../i18n/I18nProvider";
import { normalizeLatexMarkdown } from "./latexMarkdown";
import { remarkRepairMathFences } from "./remarkMathFence";

import { createArtifactResolver, remarkArtifactLinks } from "./fileArtifacts";
import { InteractiveChart } from "./InteractiveChart";
import { splitChartMarkdown } from "./chartSpec";

export type MsgRole = "user" | "assistant" | "error" | "tool" | "skill" | "checkpoint";
export type Density = "compact" | "comfortable";
type CheckpointInfo = NonNullable<NodeMsg["checkpoint"]>;
const CHECKPOINT_SUMMARY_LIMIT = 4_000;
const ARTIFACT_COLLAPSE_LIMIT = 5;
const math = createMathPlugin({ singleDollarTextMath: true });
const noArtifactResolver = createArtifactResolver([]);
const MAX_INLINE_IMAGE_URL_LENGTH = 14_000_000;
const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;

export function safeMessageImageSource(value: string): string | undefined {
  const source = value.trim();
  if (!source || source.length > MAX_INLINE_IMAGE_URL_LENGTH) return undefined;
  if (SAFE_DATA_IMAGE.test(source)) return source;
  try {
    const url = new URL(source);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const safeSource = typeof src === "string" ? safeMessageImageSource(src) : undefined;
  if (!safeSource) return alt ? <span className="m__image-blocked">{alt}</span> : null;
  return <img className="m__markdown-image" src={safeSource} alt={alt ?? ""} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
}

type ArtifactOpenHandler = (id: string, directOpen?: boolean) => void;

function RepairedMathBlock({ children, source, className }: { children: ReactNode; source: string; className?: string }) {
  const [showSource, setShowSource] = useState(false);
  return (
    <div className="m__repaired-math" data-view={showSource ? "source" : "formula"}>
      <div className="m__repaired-math-toolbar">
        <button type="button" onClick={() => setShowSource((current) => !current)}>
          {showSource ? "显示公式" : "查看源码"}
        </button>
      </div>
      {showSource
        ? <pre className="m__repaired-math-source"><code>{source}</code></pre>
        : <div className={cn("m__repaired-math-formula", className)}>{children}</div>}
    </div>
  );
}

const DefaultMarkdownPre = defaultComponents.pre as any;
const REPAIRED_MATH_TITLE = "jarvis-repaired-math:";

function MarkdownPre({ children, className, title, ...props }: any) {
  const source = typeof title === "string" && title.startsWith(REPAIRED_MATH_TITLE)
    ? title.slice(REPAIRED_MATH_TITLE.length)
    : undefined;
  if (source) {
    return <RepairedMathBlock source={source} className={className}>{children}</RepairedMathBlock>;
  }
  return <DefaultMarkdownPre className={className} title={title} {...props}>{children}</DefaultMarkdownPre>;
}

function markdownComponents(resolveArtifact: ReturnType<typeof createArtifactResolver>, onArtifactOpen?: ArtifactOpenHandler) {
  return {
    pre: MarkdownPre,
    img: ({ src, alt }: any) => <MarkdownImage src={src} alt={alt} />,
    inlineCode: ({ children }: any) => {
      const raw = String(children ?? "");
      const artifact = resolveArtifact(raw);
      if (!artifact) return <code className="inline-code">{children}</code>;
      return (
        <a href={artifactLink(artifact)} className="inline-code nodrag" onClick={(event) => {
          event.preventDefault();
          onArtifactOpen?.(artifact.id, event.ctrlKey);
        }}>
          {children}
        </a>
      );
    },
    a: ({ href, children }: any) => {
      const artifactId = artifactIdFromLink(href);
      return (
        <a
          href={href}
          className={artifactId ? "nodrag" : undefined}
          target={artifactId ? undefined : "_blank"}
          rel={artifactId ? undefined : "noreferrer"}
          onClick={artifactId ? (event) => {
            event.preventDefault();
            onArtifactOpen?.(artifactId, event.ctrlKey);
          } : undefined}
        >
          {children}
        </a>
      );
    },
  };
}

function messageUrlTransform(value: string, key: string, node: any) {
  if (key === "src" && node?.tagName === "img") return safeMessageImageSource(value) ?? "";
  const artifactId = artifactIdFromLink(value);
  return artifactId ? artifactLink({ id: artifactId }) : defaultUrlTransform(value, key, node);
}

function rangeText(range?: { fromSeq: number; toSeq: number }, prefix = "") {
  return range ? `${prefix}${range.fromSeq}..${range.toSeq}` : undefined;
}

function tokenText(value?: { tokens: number; exact: boolean }) {
  if (!value) return undefined;
  return `${value.exact ? "" : "~"}${value.tokens}`;
}

function tokenDetail(label: string, value?: { tokens: number; exact: boolean }) {
  if (!value) return undefined;
  return `${value.exact ? "exact" : "estimated"} ${label}: ${value.tokens} tokens`;
}

function boundedSummary(text: string) {
  return text.length > CHECKPOINT_SUMMARY_LIMIT
    ? `${text.slice(0, CHECKPOINT_SUMMARY_LIMIT).trimEnd()}\n\n[summary truncated]`
    : text;
}

function CheckpointView({ checkpoint, text }: { checkpoint?: CheckpointInfo; text: string }) {
  const title = checkpoint?.kind === "frozen-branch" ? "Frozen branch summary" : "Context checkpoint";
  const coverage = rangeText(checkpoint?.coverage, "covers ");
  const retainedTail = rangeText(checkpoint?.retainedTail, "tail ");
  const before = tokenText(checkpoint?.diagnostics.before);
  const after = tokenText(checkpoint?.diagnostics.after);
  const budget = before && after ? `${before} -> ${after} tokens` : undefined;
  const summaryTotal = checkpoint?.summaryUsage?.totalTokens;
  const summaryExact = checkpoint?.summaryUsage?.exact;
  const summaryUsage = typeof summaryTotal === "number" ? `${summaryExact ? "" : "~"}${summaryTotal} summary request tokens` : undefined;
  const beforeDetail = tokenDetail("before", checkpoint?.diagnostics.before);
  const afterDetail = tokenDetail("after", checkpoint?.diagnostics.after);
  const summaryCost = typeof summaryTotal === "number" ? `${summaryExact ? "exact" : "estimated"} summary request cost: ${summaryTotal} tokens` : undefined;
  const summary = boundedSummary(text);

  return (
    <details className="m__checkpoint" open={checkpoint?.reason === "manual" ? true : undefined}>
      <summary>
        <BookOpen size={13} />
        <span>{title}</span>
        {checkpoint?.reason && <em>{checkpoint.reason}</em>}
      </summary>
      <div className="m__checkpoint-body">
        {coverage && <span>{coverage}</span>}
        {retainedTail && <span>{retainedTail}</span>}
        {budget && <span>{budget}</span>}
        {summaryUsage && <span>{summaryUsage}</span>}
      </div>
      <div className="m__checkpoint-detail">
        <section>
          <h4>Projected context budget</h4>
          <dl>
            {beforeDetail && <><dt>Before</dt><dd>{beforeDetail}</dd></>}
            {afterDetail && <><dt>After</dt><dd>{afterDetail}</dd></>}
            {summaryCost && <><dt>Summary request</dt><dd>{summaryCost}</dd></>}
          </dl>
        </section>
        {summary && (
          <section>
            <h4>Checkpoint summary</h4>
            <div className="m__checkpoint-summary">
              <Streamdown
                mode="static"
                parseIncompleteMarkdown={false}
                plugins={{ math, code }}
                remarkPlugins={[remarkGfm, remarkRepairMathFences]}
                components={markdownComponents(noArtifactResolver)}
                urlTransform={messageUrlTransform}
                linkSafety={{ enabled: true }}
              >
                {normalizeLatexMarkdown(summary)}
              </Streamdown>
            </div>
          </section>
        )}
      </div>
    </details>
  );
}

function ThinkingView({ text }: { text: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <div className={`m__thinking ${open ? "is-open" : "is-collapsed"}`}>
      <button
        className="m__thinking-toggle"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Brain size={13} />
              <span>{t("message.thinkingLabel")}</span>
      </button>
      <div className={`m__thinking-collapse ${open ? "" : "is-collapsed"}`} aria-hidden={!open}>
        <div className="m__thinking-body">{text}</div>
      </div>
    </div>
  );
}

function structuredValue(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function safeExternalUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch { return undefined; }
}

function StructuredPart({ part, onArtifactOpen }: { part: Exclude<JarvisMessagePart, TextMessagePart | ReasoningMessagePart>; onArtifactOpen?: ArtifactOpenHandler }) {
  if (part.type === "image") {
    const src = part.source.type === "url" ? part.source.url : `data:${part.source.mimeType};base64,${part.source.data}`;
    return <div className="m__part-image"><MarkdownImage src={src} alt={part.alt ?? part.filename ?? ""} /></div>;
  }
  if (part.type === "file") {
    if (part.artifactId) return <button type="button" className="m__aui-file nodrag" onClick={(event) => onArtifactOpen?.(part.artifactId!, event.ctrlKey)}><FileText size={13} aria-hidden="true" />{part.name}</button>;
    const href = safeExternalUrl(part.url);
    return href
      ? <a className="m__aui-file" href={href} target="_blank" rel="noreferrer"><FileText size={13} aria-hidden="true" />{part.name}</a>
      : <span className="m__aui-file"><FileText size={13} aria-hidden="true" />{part.name}</span>;
  }
  if (part.type === "source") {
    const href = safeExternalUrl(part.url);
    return href ? <a className="m__aui-source" href={href} target="_blank" rel="noreferrer">{part.title || href}</a> : null;
  }
  const input = structuredValue(part.input);
  const output = structuredValue(part.output);
  return (
    <details className={`m__aui-tool ${part.state === "output-error" ? "is-error" : ""}`}>
      <summary>{part.toolName} · {part.state}</summary>
      {input && <pre>{input}</pre>}
      {output && <pre>{output}</pre>}
      {part.errorText && <div role="status">{part.errorText}</div>}
    </details>
  );
}

const MarkdownTextPart = memo(function MarkdownTextPart({ part, streaming, density, artifacts, onArtifactOpen }: {
  part: TextMessagePart;
  streaming: boolean;
  density: Density;
  artifacts?: FileArtifactRef[];
  onArtifactOpen?: ArtifactOpenHandler;
}) {
  const resolveArtifact = useMemo(() => createArtifactResolver(artifacts ?? []), [artifacts]);
  const components = useMemo(() => markdownComponents(resolveArtifact, onArtifactOpen), [resolveArtifact, onArtifactOpen]);
  const artifactPlugin = useMemo(() => {
    const transform = remarkArtifactLinks(artifacts ?? []);
    return () => transform;
  }, [artifacts]);
  const remarkPlugins = useMemo(
    () => streaming
      ? [remarkGfm, artifactPlugin] as any
      : [remarkGfm, remarkRepairMathFences, artifactPlugin] as any,
    [artifactPlugin, streaming],
  );
  const segments = useMemo(() => splitChartMarkdown(part.text), [part.text]);
  const lastMarkdownIndex = segments.reduce((last, segment, index) => segment.kind === "markdown" ? index : last, -1);
  return (
    <div className="m__md-part">
      {segments.map((segment, index) => segment.kind === "chart" ? (
        <InteractiveChart key={`chart-${index}`} spec={segment.spec} density={density} />
      ) : (
        <Streamdown
          key={`markdown-${index}`}
          mode={streaming ? "streaming" : "static"}
          isAnimating={streaming && index === lastMarkdownIndex}
          parseIncompleteMarkdown={streaming && index === lastMarkdownIndex}
          plugins={{ math, code }}
          remarkPlugins={remarkPlugins}
          components={components}
          urlTransform={messageUrlTransform}
          linkSafety={{ enabled: true }}
          caret={streaming && index === lastMarkdownIndex ? "block" : undefined}
          codeBlockMaxHeight={density === "compact" ? 240 : 400}
        >
          {normalizeLatexMarkdown(segment.text)}
        </Streamdown>
      ))}
    </div>
  );
});

function AssistantContent({
  parts: messageParts,
  text,
  thinking,
  contentParts,
  streaming,
  density,
  artifacts,
  onArtifactOpen,
}: {
  text: string;
  parts?: JarvisMessagePart[];
  thinking?: string;
  contentParts?: LiveTurnContentPart[];
  streaming: boolean;
  density: Density;
  artifacts?: FileArtifactRef[];
  onArtifactOpen?: ArtifactOpenHandler;
}) {
  const parts: JarvisMessagePart[] = messageParts?.length
    ? messageParts
    : contentParts?.length
    ? contentParts.map((part) => ({ id: part.partId, type: part.kind === "thinking" ? "reasoning" as const : "text" as const, text: part.text }))
    : [
        ...(thinking ? [{ id: "legacy-thinking", type: "reasoning" as const, text: thinking }] : []),
        { id: "legacy-text", type: "text" as const, text },
      ];
  const explicitlyRunning = [...parts].reverse().find((part): part is TextMessagePart => part.type === "text" && part.status === "running");
  const fallbackRunning = streaming ? [...parts].reverse().find((part): part is TextMessagePart => part.type === "text" && part.status !== "complete") : undefined;
  const runningTextId = explicitlyRunning?.id ?? fallbackRunning?.id;
  return (
    <div className="m__md">
      {parts.map((part) => part.type === "reasoning" ? (
        <ThinkingView key={part.id} text={part.text} />
      ) : part.type === "text" ? (
        <MarkdownTextPart key={part.id} part={part} streaming={part.id === runningTextId} density={density} artifacts={artifacts} onArtifactOpen={onArtifactOpen} />
      ) : (
        <StructuredPart key={part.id} part={part} onArtifactOpen={onArtifactOpen} />
      ))}
    </div>
  );
}

type MessageProps = {
  role: MsgRole;
  text: string;
  parts?: JarvisMessagePart[];
  thinking?: string;
  contentParts?: LiveTurnContentPart[];
  images?: { data: string; mimeType: string }[];
  fileMentions?: FileMentionRef[];
  artifacts?: FileArtifactRef[];
  selectionNotes?: SelectionContextNote[];
  density?: Density;
  streaming?: boolean;
  showActions?: boolean;
  meta?: string;
  checkpoint?: CheckpointInfo;
  canRegenerate?: boolean;
  canEdit?: boolean;
  onRegenerate?: () => void;
  onEditResend?: (text: string) => void;
  onEditResendWithSeq?: (seq: number | undefined, text: string) => void;
  onRetry?: () => void;
  sourceSeq?: number;
  onBranch?: (mode: MessageBranchMode, sourceSeq: number) => void | Promise<void>;
  messageSeq?: number;
  questionNumber?: number;
};

function equalMessageProps(previous: MessageProps, next: MessageProps) {
  return previous.role === next.role &&
    previous.text === next.text &&
    previous.questionNumber === next.questionNumber &&
    previous.thinking === next.thinking &&
    previous.parts === next.parts &&
    previous.contentParts === next.contentParts &&
    previous.images === next.images &&
    previous.fileMentions === next.fileMentions &&
    previous.artifacts === next.artifacts &&
    previous.selectionNotes === next.selectionNotes &&
    previous.density === next.density &&
    previous.streaming === next.streaming &&
    previous.showActions === next.showActions &&
    previous.meta === next.meta &&
    previous.checkpoint === next.checkpoint &&
    previous.canRegenerate === next.canRegenerate &&
    previous.canEdit === next.canEdit &&
    previous.sourceSeq === next.sourceSeq &&
    previous.messageSeq === next.messageSeq &&
    previous.onRegenerate === next.onRegenerate &&
    previous.onEditResend === next.onEditResend &&
    previous.onEditResendWithSeq === next.onEditResendWithSeq &&
    previous.onRetry === next.onRetry &&
    previous.onBranch === next.onBranch;
}

// 共用消息组件：画布节点与 ChatView 都用它。助手消息渲染 Markdown，其余纯文本。
export const Message = memo(function Message({
  role,
  parts,
  text,
  thinking,
  contentParts,
  images,
  fileMentions,
  artifacts,
  selectionNotes,
  density = "comfortable",
  streaming = false,
  showActions = true,
  meta,
  checkpoint,
  canRegenerate = false,
  canEdit = false,
  onRegenerate,
  onEditResend,
  onEditResendWithSeq,
  onRetry,
  sourceSeq,
  onBranch,
  messageSeq,
  questionNumber,
}: MessageProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [branchOpen, setBranchOpen] = useState(false);
  const [artifactError, setArtifactError] = useState<string | null>(null);
  const [expandedArtifacts, setExpandedArtifacts] = useState(false);
  const editFieldId = useId();
  const artifactListId = `${editFieldId}-artifact-list`;
  const collapsibleArtifacts = Boolean(artifacts && artifacts.length > ARTIFACT_COLLAPSE_LIMIT);
  const artifactExpanded = !collapsibleArtifacts || expandedArtifacts;
  const copyText = parts?.length
    ? textFromMessageParts(parts)
    : contentParts?.length
    ? contentParts.filter((part) => part.kind === "text").map((part) => part.text).join("")
    : text;
  const hasAssistantAnswer = parts?.length
    ? parts.some((part) => part.type !== "reasoning")
    : Boolean(copyText.trim() || images?.length || artifacts?.length);
  // Internal reasoning is a timeline state, not a user-facing answer. Keeping
  // its action bar hidden prevents controls from landing between Thinking and
  // the tool call that follows it.
  const showActionBar = showActions && (role !== "assistant" || hasAssistantAnswer);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopyError(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 1100);
    } catch {
      setCopyError("无法复制消息。");
    }
  }

  function submitEdit() {
    const next = draft.trim();
    if (!next) return;
    if (onEditResendWithSeq) onEditResendWithSeq(sourceSeq, next);
    else onEditResend?.(next);
    setEditing(false);
  }

  async function artifactAction(id: string, action?: "open" | "reveal" | "preview") {
    const artifact = artifacts?.find((item) => item.id === id);
    action ??= artifact?.project && (artifact.kind === "text" || artifact.kind === "image") ? "preview" : "open";
    try {
      const api = window.api?.artifacts;
      if (!api) throw new Error("文件打开服务不可用，请重新启动 JARVIS。");
      const result = await api.action({ id, action });
      if (!result.ok) setArtifactError(result.message || "无法打开文件。");
      else {
        setArtifactError(null);
        if (action === "preview" && result.preview) {
          window.dispatchEvent(new CustomEvent("Jarvis:preview-file", { detail: result.preview }));
        }
      }
    } catch (error) {
      setArtifactError(error instanceof Error ? error.message : "无法打开文件。");
    }
  }

  async function copyArtifactPath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      setArtifactError(null);
    } catch {
      setArtifactError("无法复制文件路径。");
    }
  }

  return (
    <div className={`m m--${role} m--${density} ${editing ? "m--editing" : ""}`} data-message-seq={typeof messageSeq === "number" ? messageSeq : undefined} data-question-number={role === "user" ? questionNumber : undefined}>
      {role === "user" && <div className="m__question-label">{t("message.you")}{questionNumber !== undefined && <span> · {String(questionNumber).padStart(2, "0")}</span>}</div>}
      {images && images.length > 0 && (
        <div className="m__images">
          {images.map((image, index) => (
            <MarkdownImage key={`${image.mimeType}-${index}`} src={`data:${image.mimeType};base64,${image.data}`} alt={`Image ${index + 1}`} />
          ))}
        </div>
      )}

      {fileMentions && fileMentions.length > 0 && (
        <div className="m__file-mentions" aria-label={t("message.referencedFiles")}>
          {fileMentions.map((mention) => {
            const fileName = mention.path.split("/").pop() || mention.path;
            return (
              <div className="m__file-mention" key={`${mention.root}:${mention.path}`} title={`@${mention.root}/${mention.path}`}>
                <FileText size={13} aria-hidden="true" />
                <span className="m__file-mention-info">
                  <strong>@{fileName}</strong>
                  <small>{mention.path}</small>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {selectionNotes && selectionNotes.length > 0 && (
        <div className="m__selection-notes" aria-label={t("selection.contextNotes")}>
          {selectionNotes.map((note, index) => (
            <div className="m__selection-note" key={note.id || index}>
              <blockquote>{note.text}</blockquote>
              {note.annotation && (
                <div className="m__selection-note-annotation">
                  <span>{t("selection.annotationLabel")}：</span>{note.annotation}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <div className={cn(fieldClassName, "m__edit nodrag")} data-state="open">
          <textarea
            id={editFieldId}
            value={draft}
            className="m__edit-input"
            aria-label={t("message.editResend")}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submitEdit();
            }}
            autoFocus
          />
          <div className="m__edit-actions">
            <button className={buttonClassName("default", "m__edit-cancel")} type="button" onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </button>
            <button className={buttonClassName("primary", "m__edit-submit")} type="button" onClick={submitEdit}>
              {t("message.resend")}
            </button>
          </div>
        </div>
      ) : role === "checkpoint" ? (
        <CheckpointView checkpoint={checkpoint} text={text} />
      ) : role === "skill" ? (
        <span className="m__plain m__skill"><BookOpen size={13} /> {text}</span>
      ) : role === "assistant" ? (
        <>
          <AssistantContent text={text} parts={parts} thinking={thinking} contentParts={contentParts} streaming={streaming} density={density} artifacts={artifacts} onArtifactOpen={(id, directOpen) => void artifactAction(id, directOpen ? "open" : undefined)} />
          {artifacts && artifacts.length > 0 && (
            <div className="m__artifacts nodrag" aria-label="Generated files">
              <div className="m__artifacts-header">
                <strong>{t("message.generatedFiles")}</strong>
                <span>{artifacts.length}</span>
              </div>
              <div className="m__artifact-list" id={artifactListId} data-expanded={artifactExpanded}>
                {artifacts.map((artifact, index) => (
                  <div className="m__artifact" key={artifact.id} data-status={artifact.status} hidden={collapsibleArtifacts && !artifactExpanded && index >= ARTIFACT_COLLAPSE_LIMIT}>
                    <button className="m__artifact-main nodrag" type="button" onClick={(event) => void artifactAction(artifact.id, event.ctrlKey ? "open" : undefined)} disabled={artifact.status !== "available"}>
                      <FileText size={16} aria-hidden="true" />
                      <span><strong>{artifact.name}</strong><small>{artifact.project?.path || artifact.displayPath}</small></span>
                    </button>
                    <button type="button" className="m__artifact-action nodrag" aria-label="Reveal file in folder" title="Reveal file in folder" onClick={() => void artifactAction(artifact.id, "reveal")}><FolderOpen size={16} /></button>
                    <button type="button" className="m__artifact-action nodrag" aria-label="Copy file path" title="Copy file path" onClick={() => void copyArtifactPath(artifact.displayPath)}><Copy size={16} /></button>
                  </div>
                ))}
              </div>
              {collapsibleArtifacts && (
                <button
                  type="button"
                  className="m__artifact-toggle nodrag"
                  aria-expanded={artifactExpanded}
                  aria-controls={artifactListId}
                  aria-label={artifactExpanded ? "Collapse generated files" : "Expand generated files"}
                  onClick={() => setExpandedArtifacts((expanded) => !expanded)}
                >
                  <span>{artifactExpanded ? t("message.hideExtraFiles") : t("message.showMoreFiles", { count: artifacts.length - ARTIFACT_COLLAPSE_LIMIT })}</span>
                  {artifactExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
              )}
            </div>
          )}
          {artifactError && <div className="m__artifact-error" role="status">{artifactError}</div>}
        </>
      ) : text || !selectionNotes?.length ? (
        role === "user" ? <UserMessageBody text={text} density={density} /> : <span className="m__plain">{text}</span>
      ) : null}
      {showActionBar && !editing && (
        <div className="m__bar nodrag">
          {copyText && <button onClick={copy} title={copied ? t("common.copied") : t("common.copy")} aria-label={copied ? t("common.copied") : t("common.copy")}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>}
          <span className="m__sr-status" aria-live="polite">{copyError ?? (copied ? t("common.copied") : "")}</span>
          {canRegenerate && (
            <button onClick={onRegenerate} title={t("message.regenerate")} aria-label={t("message.regenerate")}>
              <RefreshCcw size={13} />
            </button>
          )}
          {canEdit && (
            <button onClick={() => { setDraft(text); setEditing(true); }} title={t("message.editResend")} aria-label={t("message.editResend")}>
              <Pencil size={13} />
            </button>
          )}
          {role !== "user" && typeof sourceSeq === "number" && onBranch && (
            <button onClick={() => setBranchOpen(true)} title={t("message.branch")} aria-label={t("message.branch")}>
              <IconSplit size={13} />
            </button>
          )}
          {meta && <span className="m__meta">{meta}</span>}
        </div>
      )}
      {role === "error" && onRetry && (
        <button className={buttonClassName("default", "m__retry nodrag")} type="button" onClick={onRetry}>
          <RefreshCcw aria-hidden="true" />
          {t("message.retry")}
        </button>
      )}
      {role !== "user" && branchOpen && typeof sourceSeq === "number" && onBranch && (
        <MessageBranchDialog
          open={branchOpen}
          onOpenChange={setBranchOpen}
          onSelect={(mode) => onBranch(mode, sourceSeq)}
        />
      )}
    </div>
  );
}, equalMessageProps);

function UserMessageBody({ text, density }: { text: string; density: Density }) {
  const { t } = useI18n();
  const textRef = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const id = useId();
  useLayoutEffect(() => {
    const element = textRef.current;
    if (!element) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || (density === "compact" ? 13 : 15) * 1.65;
      setOverflows(element.scrollHeight > lineHeight * (density === "compact" ? 6 : 8) + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [density, text]);

  function toggle() {
    const message = textRef.current?.closest<HTMLElement>(".m");
    const scroll = message?.closest<HTMLElement>(".scroll, .card__body");
    const top = message?.getBoundingClientRect().top;
    setExpanded((current) => !current);
    // Keep the question itself in place when collapsing a tall historical message.
    if (expanded && scroll && top !== undefined) requestAnimationFrame(() => {
      const height = scroll.getBoundingClientRect().height;
      const scale = scroll.clientHeight > 0 && height > 0 ? height / scroll.clientHeight : 1;
      if (message) scroll.scrollTop += (message.getBoundingClientRect().top - top) / scale;
    });
  }

  return (
    <div className="m__plain m__user-body" data-expanded={expanded}>
      <span className="m__user-text" ref={textRef} id={id}>{text}</span>
      {overflows && <button type="button" className="m__expand nodrag" aria-expanded={expanded} aria-controls={id} onClick={toggle}>
        {expanded ? t("message.collapseText") : t("message.expandText")}
        {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
      </button>}
    </div>
  );
}
