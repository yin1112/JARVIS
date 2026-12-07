import { describe, expect, it } from "vitest";
import { buttonClassName, cn, fieldClassName, iconButtonClassName } from "./styles";

describe("shared JARVIS UI styles", () => {
  it("combines optional classes without empty fragments", () => {
    expect(cn("base", false, undefined, "extra")).toBe("base extra");
  });

  it("uses semantic tokens for button variants and states", () => {
    const primary = buttonClassName("primary");
    const danger = buttonClassName("danger");

    expect(primary).toContain("bg-Jarvis-accent");
    expect(primary).toContain("text-Jarvis-on-accent");
    expect(primary).toContain("hover:bg-Jarvis-accent-hover");
    expect(danger).toContain("border-Jarvis-border-strong");
    expect(danger).toContain("bg-transparent");
    expect(danger).toContain("text-Jarvis-muted");
    expect(danger).toContain("hover:border-Jarvis-err/60");
    expect(danger).toContain("hover:bg-Jarvis-err/10");
    expect(danger).toContain("hover:text-Jarvis-err");
    expect(primary).toContain("focus-visible:outline-Jarvis-accent");
  });

  it("provides shared field and icon button contracts", () => {
    expect(fieldClassName).toContain("bg-Jarvis-surface-2");
    expect(fieldClassName).toContain("focus:border-Jarvis-accent");
    expect(iconButtonClassName("danger")).toContain("hover:text-Jarvis-err");
  });

  it("keeps the primary icon button free of the transparent default background", () => {
    expect(iconButtonClassName("default")).toContain("bg-transparent");
    expect(iconButtonClassName("primary")).toContain("bg-Jarvis-accent");
    expect(iconButtonClassName("primary")).toContain("text-Jarvis-on-accent");
    expect(iconButtonClassName("primary")).not.toContain("bg-transparent");
    expect(iconButtonClassName("primary")).not.toContain("text-Jarvis-muted");
  });
});
