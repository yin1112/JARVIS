import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../ipcSafeSend", () => ({ sendToWindow: vi.fn(() => true) }));

import { eventJournal, publishRendererEvent } from "./journal";
import { sendToWindow } from "../ipcSafeSend";

describe("event journal", () => {
  beforeEach(() => {
    eventJournal.reset();
    vi.mocked(sendToWindow).mockClear();
  });

  it("assigns monotonic revisions and replays after a cursor", () => {
    const first = eventJournal.publish("memory", { type: "changed", id: "m1" }, 10);
    const second = eventJournal.publish("memory", { type: "changed", id: "m2" }, 20);

    expect(first.revision).toBe(1);
    expect(second.revision).toBe(2);
    expect(eventJournal.snapshot("memory", 1)).toMatchObject({
      latestRevision: 2,
      truncated: false,
      events: [{ revision: 2, payload: { id: "m2" } }],
    });
  });

  it("sends the same envelope that is retained for replay", () => {
    const envelope = publishRendererEvent(() => null, "mcp:status", "mcp", { state: "ready" });
    expect(sendToWindow).toHaveBeenCalledWith(expect.any(Function), "mcp:status", envelope);
    expect(eventJournal.snapshot("mcp").events).toEqual([envelope]);
  });
});
