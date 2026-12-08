import { describe, expect, it } from "vitest";
import { normalizeLatexMarkdown } from "./latexMarkdown";

describe("normalizeLatexMarkdown", () => {
  it("normalizes standard escaped LaTeX delimiters", () => {
    expect(normalizeLatexMarkdown("Inline \\(A^2\\)\n\n\\[x^\\top A x\\]")).toBe(
      "Inline $A^2$\n\n\n$$\nx^\\top A x\n$$\n",
    );
  });

  it("does not guess whether bare brackets contain mathematics", () => {
    const input = "Text [ x^2+y^2=z^2 ] and (A).";
    expect(normalizeLatexMarkdown(input)).toBe(input);
  });

  it("preserves LaTeX grouping commands inside math", () => {
    const input = "\\[x^\\mathrm{T}Ax=x^\\mathrm{T}\\left(\\frac{A+A^\\mathrm{T}}{2}\\right)x.\\]";
    expect(normalizeLatexMarkdown(input)).toBe(
      "\n$" + "$\nx^\\mathrm{T}Ax=x^\\mathrm{T}\\left(\\frac{A+A^\\mathrm{T}}{2}\\right)x.\n$" + "$\n",
    );
  });

  it("leaves complete and incomplete fences to the Markdown AST pipeline", () => {
    const incomplete = "```tex\n\\(x\\)\n\\[y\\]";
    const complete = "````tex\n\\(x\\)\n````\nOutside \\(z\\)";
    expect(normalizeLatexMarkdown(incomplete)).toBe(incomplete);
    expect(normalizeLatexMarkdown(complete)).toBe("````tex\n\\(x\\)\n````\nOutside $z$");
  });

  it("protects arbitrary inline-code delimiters and indented code", () => {
    const input = "``code ` \\(x\\)``\n    \\[y\\]\nOutside \\(z\\)";
    expect(normalizeLatexMarkdown(input)).toBe("``code ` \\(x\\)``\n    \\[y\\]\nOutside $z$");
  });

  it("does not rewrite prose parentheses or code", () => {
    const input = "说明（普通文本） and (ordinary words)\n\n`(A)`\n\n```ts\n[A=x]\n```";
    expect(normalizeLatexMarkdown(input)).toBe(input);
  });
});
