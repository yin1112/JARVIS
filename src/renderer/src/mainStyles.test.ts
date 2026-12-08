import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("renderer stylesheet entrypoint", () => {
  it("loads React Flow base styles before the canvas skin", () => {
    const source = readFileSync(resolve(__dirname, "main.tsx"), "utf8");

    expect(source).toContain('import "@xyflow/react/dist/style.css";');
    expect(source.indexOf('import "@xyflow/react/dist/style.css";')).toBeLessThan(
      source.indexOf('import "./canvas/canvas.css";'),
    );
  });

  it("loads semantic tokens before Tailwind utilities and keeps the documented style layers", () => {
    const source = readFileSync(resolve(__dirname, "main.tsx"), "utf8");

    expect(source.indexOf('import "./tokens.css";')).toBeLessThan(
      source.indexOf('import "./tailwind.css";'),
    );
    expect(source).toContain('import "./shell.css";');
    expect(source).toContain('import "./message/message.css";');
    expect(source).toContain('import "./canvas/canvas.css";');
  });
});

describe("Tailwind semantic theme", () => {
  it("maps the JARVIS semantic token families without literal color values", () => {
    const source = readFileSync(resolve(__dirname, "tailwind.css"), "utf8");

    for (const token of [
      "--color-Jarvis-bg",
      "--color-Jarvis-surface",
      "--color-Jarvis-text",
      "--color-Jarvis-accent",
      "--color-Jarvis-warn",
      "--color-Jarvis-code-bg",
      "--font-Jarvis-ui",
      "--font-Jarvis-mono",
      "--radius-Jarvis-lg",
      "--shadow-Jarvis-float",
      "--spacing-Jarvis-1",
      "--ease-Jarvis",
    ]) {
      expect(source).toContain(token);
    }
    expect(source).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(/i);
    for (const dependency of ["streamdown/dist/*.js", "@streamdown/code/dist/*.js", "@streamdown/math/dist/*.js"]) {
      expect(source).toContain(dependency);
    }
    for (const semantic of ["--color-background", "--color-foreground", "--color-muted", "--color-muted-foreground", "--color-border", "--color-primary"]) {
      expect(source).toContain(semantic);
    }
  });
});
