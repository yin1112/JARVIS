import { describe, expect, it } from "vitest";
import { toAssistantMessage, toAssistantRuntimeMessages } from "./assistantRuntime";

describe("assistant runtime message conversion", () => {
  it("converts typed text, reasoning, image and source parts", () => {
    const message = toAssistantMessage({
      id: 1,
      seq: 7,
      role: "assistant",
      text: "",
      parts: [
        { id: "r", type: "reasoning", text: "check" },
        { id: "t", type: "text", text: "answer" },
        { id: "i", type: "image", source: { type: "url", url: "https://images.example/a.png" }, alt: "diagram" },
        { id: "s", type: "source", url: "https://example.com", title: "Source" },
      ],
    });

    expect(message.id).toBe("assistant:7");
    expect(message.content).toEqual([
      { type: "reasoning", text: "check" },
      { type: "text", text: "answer" },
      { type: "image", image: "https://images.example/a.png", filename: undefined },
      { type: "source", sourceType: "url", id: "s", url: "https://example.com", title: "Source" },
    ]);
  });

  it("marks the active assistant message as running", () => {
    const message = toAssistantMessage({ id: "live", role: "assistant", text: "partial", streaming: true });
    expect(message.status).toEqual({ type: "running" });
  });


  it("represents grouped process items as one runtime presentation message", () => {
    const process = { kind: "process" as const, key: "process-1", current: true, messages: [{ id: 1, role: "tool", text: "run" }] };
    const messages = toAssistantRuntimeMessages([process], true, 1);
    expect(messages).toEqual([{ id: "process-1", role: "assistant", text: "", presentation: process }]);
  });
});
