import { AssistantRuntimeProvider, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from "@assistant-ui/react";
import { createContext, useContext, type ReactNode } from "react";
import type { JarvisMessagePart } from "../../../common/messageParts";
import type { TurnTimelineRenderItem } from "./toolTimeline";

export type AssistantRuntimeMessage = {
  id: number | string;
  seq?: number;
  role: string;
  text: string;
  parts?: JarvisMessagePart[];
  streaming?: boolean;
  /** Product-specific presentation payload, such as a grouped tool timeline. */
  presentation?: unknown;
};

type AssistantMessagePresentation = {
  render: (message: AssistantRuntimeMessage) => ReactNode;
};

const AssistantMessagePresentationContext = createContext<AssistantMessagePresentation | null>(null);

export function useAssistantMessagePresentation() {
  const presentation = useContext(AssistantMessagePresentationContext);
  if (!presentation) throw new Error("Assistant message renderer must be used inside JarvisAssistantRuntime");
  return presentation;
}

export function toAssistantRuntimeMessages<T extends AssistantRuntimeMessage>(
  items: readonly TurnTimelineRenderItem<T>[],
  streaming: boolean,
  lastMessageId: string | number | undefined,
): AssistantRuntimeMessage[] {
  return items.map((item) => item.kind === "message"
    ? { ...item.message, streaming: item.message.role === "assistant" && streaming && item.message.id === lastMessageId }
    : { id: item.key, role: "assistant", text: "", presentation: item });
}

function runtimeParts(message: AssistantRuntimeMessage): ThreadMessageLike["content"] {
  const content: Array<Exclude<ThreadMessageLike["content"], string>[number]> = [];
  if (message.parts?.length) {
    for (const part of message.parts) {
      if (part.type === "text") content.push({ type: "text", text: part.text });
      else if (part.type === "reasoning") content.push({ type: "reasoning", text: part.text });
      else if (part.type === "image") {
        const image = part.source.type === "url" ? part.source.url : `data:${part.source.mimeType};base64,${part.source.data}`;
        content.push({ type: "image", image, filename: part.filename });
      } else if (part.type === "source") content.push({ type: "source", sourceType: "url", id: part.id, url: part.url, title: part.title });
      else if (part.type === "file" && part.url) content.push({ type: "file", data: part.url, mimeType: part.mimeType ?? "application/octet-stream", filename: part.name, sourceType: "url" });
      else if (part.type === "tool-call") content.push({ type: "tool-call", toolCallId: part.toolCallId, toolName: part.toolName, args: part.input == null ? undefined : JSON.parse(JSON.stringify(part.input)), result: part.output, isError: part.state === "output-error" });
    }
    return content;
  }
  if (message.text) content.push({ type: "text", text: message.text });
  return content;
}

export function toAssistantMessage(message: AssistantRuntimeMessage): ThreadMessageLike {
  const role = message.role === "user" ? "user" : "assistant";
  return {
    id: `${message.role}:${String(message.seq ?? message.id)}`,
    role,
    content: runtimeParts(message),
    status: role === "assistant"
      ? message.streaming
        ? { type: "running" }
        : { type: "complete", reason: "stop" }
      : undefined,
    metadata: { custom: { jarvisMessage: message } },
  };
}

function appendText(message: AppendMessage): string {
  return message.content
    .filter((part): part is Extract<(typeof message.content)[number], { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function JarvisAssistantRuntime({
  messages,
  running,
  onNew,
  onCancel,
  onReload,
  renderMessage,
  children,
}: {
  messages: readonly AssistantRuntimeMessage[];
  running: boolean;
  onNew: (text: string) => Promise<void>;
  onCancel: () => Promise<void>;
  onReload: () => Promise<void>;
  renderMessage: (message: AssistantRuntimeMessage) => ReactNode;
  children: ReactNode;
}) {
  const runtime = useExternalStoreRuntime({
    messages,
    isRunning: running,
    convertMessage: toAssistantMessage,
    onNew: async (message) => onNew(appendText(message)),
    onCancel,
    onReload: async () => onReload(),
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <AssistantMessagePresentationContext.Provider value={{ render: renderMessage }}>
        {children}
      </AssistantMessagePresentationContext.Provider>
    </AssistantRuntimeProvider>
  );
}
