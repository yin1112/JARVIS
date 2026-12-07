import { describe, expect, it } from "vitest";
import { stripJARVISClaudeHooks } from "./legacyHooks";

const JarvisHook = {
  type: "http",
  url: "http://127.0.0.1:31581/claude",
  headers: { Authorization: "Bearer t", "X-JARVIS": "Jarvis-agent-activity-stream" },
};
const userHook = { type: "command", command: "node user.js" };

describe("stripJARVISClaudeHooks", () => {
  it("removes JARVIS hooks and keeps user hooks in the same group", () => {
    const settings = {
      hooks: {
        PostToolUse: [{ matcher: "Bash", hooks: [userHook, JarvisHook] }],
        Stop: [{ hooks: [JarvisHook] }],
        PreToolUse: [{ matcher: "Write", hooks: [userHook] }],
      },
      model: "keep-me",
    };

    const next = stripJARVISClaudeHooks(settings);

    expect(next).toEqual({
      hooks: {
        PostToolUse: [{ matcher: "Bash", hooks: [userHook] }],
        PreToolUse: [{ matcher: "Write", hooks: [userHook] }],
      },
      model: "keep-me",
    });
  });

  it("drops flat JARVIS hooks written by early versions", () => {
    expect(stripJARVISClaudeHooks({ hooks: { SessionStart: [JarvisHook] } })).toEqual({ hooks: {} });
  });

  it("returns the same object when nothing matches", () => {
    const settings = { hooks: { PostToolUse: [{ hooks: [userHook] }] } };
    expect(stripJARVISClaudeHooks(settings)).toBe(settings);
  });
});
