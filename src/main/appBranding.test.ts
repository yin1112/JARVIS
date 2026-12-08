import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { developmentIconPath } from "./appBranding";

describe("developmentIconPath", () => {
  it("uses the JARVIS PNG from the project build resources while developing", () => {
    expect(developmentIconPath("/workspace/Jarvis", false)).toBe(join("/workspace/Jarvis", "build", "icon.png"));
  });

  it("does not depend on a source-tree icon after the app is packaged", () => {
    expect(developmentIconPath("/workspace/Jarvis", true)).toBeUndefined();
  });
});
