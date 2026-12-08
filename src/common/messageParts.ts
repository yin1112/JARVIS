export type MessagePartStatus = "running" | "complete" | "incomplete";

export type TextMessagePart = {
  id: string;
  type: "text";
  text: string;
  status?: MessagePartStatus;
};

export type ReasoningMessagePart = {
  id: string;
  type: "reasoning";
  text: string;
  status?: MessagePartStatus;
};

export type ImageMessagePart = {
  id: string;
  type: "image";
  source: { type: "url"; url: string } | { type: "base64"; data: string; mimeType: string };
  alt?: string;
  filename?: string;
};

export type FileMessagePart = {
  id: string;
  type: "file";
  name: string;
  mimeType?: string;
  url?: string;
  artifactId?: string;
};

export type SourceMessagePart = {
  id: string;
  type: "source";
  url: string;
  title?: string;
};

export type ToolMessagePart = {
  id: string;
  type: "tool-call";
  toolCallId: string;
  toolName: string;
  state: "input-streaming" | "input-available" | "output-available" | "output-error" | "approval-required";
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

export type JarvisMessagePart =
  | TextMessagePart
  | ReasoningMessagePart
  | ImageMessagePart
  | FileMessagePart
  | SourceMessagePart
  | ToolMessagePart;

export function textFromMessageParts(parts: readonly JarvisMessagePart[] | undefined): string {
  return parts?.filter((part): part is TextMessagePart => part.type === "text").map((part) => part.text).join("") ?? "";
}
