import { describe, expect, it } from "vitest";
import { fencedMathFormula, hasOuterMathDelimiters, remarkRepairMathFences, unwrapMathDelimiters } from "./remarkMathFence";

describe("remarkRepairMathFences", () => {
  it("recognizes explicit math languages, delimiters and richer formula structures", () => {
    expect(fencedMathFormula("latex", String.raw`\frac{a}{b}=c`)).toBe(String.raw`\frac{a}{b}=c`);
    expect(fencedMathFormula("katex", String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`)).toContain("bmatrix");
    expect(fencedMathFormula("text", String.raw`\frac{a}{b}=c`)).toBe(String.raw`\frac{a}{b}=c`);
    expect(fencedMathFormula("text", "x_i^2")).toBe("x_i^2");
    expect(fencedMathFormula("text", "α+β=γ")).toBe("α+β=γ");
    expect(fencedMathFormula("", "$x+y$")).toBe("x+y");
    expect(fencedMathFormula("text", String.raw`\[\text{速度}=v\]`)).toBe(String.raw`\text{速度}=v`);
    expect(hasOuterMathDelimiters(String.raw`\[x^2=1\]`)).toBe(true);
    expect(unwrapMathDelimiters(String.raw`\[x^2=1\]`)).toBe("x^2=1");
  });

  it("rejects prose, source code, markup, large guessed blocks and unrelated languages", () => {
    expect(fencedMathFormula("text", "This is an ordinary sentence.")).toBeUndefined();
    expect(fencedMathFormula("text", "const result = left === right;")).toBeUndefined();
    expect(fencedMathFormula("text", "if (x == y) return true;")).toBeUndefined();
    expect(fencedMathFormula("text", "状态 = 正常")).toBeUndefined();
    expect(fencedMathFormula("text", '{"x": 1}')).toBeUndefined();
    expect(fencedMathFormula("ts", "L(x)=0")).toBeUndefined();
    expect(fencedMathFormula("text", "x=" + "1".repeat(1_201))).toBeUndefined();
    expect(fencedMathFormula("tex", "x=" + "1".repeat(1_201))).toBeDefined();
  });

  it("promotes matching code AST nodes to annotated math nodes", () => {
    const mathNode: any = { type: "code", lang: "text", value: "L(x)=0" };
    const codeNode: any = { type: "code", lang: "text", value: "const x = 1;" };
    const tree: any = { type: "root", children: [mathNode, { type: "blockquote", children: [codeNode] }] };

    remarkRepairMathFences()(tree);

    expect(mathNode.type).toBe("math");
    expect(mathNode.value).toBe("L(x)=0");
    expect(mathNode.data.hName).toBe("div");
    expect(mathNode.data.hChildren[0]).toMatchObject({
      type: "element",
      tagName: "pre",
      children: [{
        tagName: "code",
        properties: { className: ["language-math", "math-display"] },
        children: [{ type: "text", value: "L(x)=0" }],
      }],
    });
    expect(mathNode.data.hChildren[1]).toMatchObject({ tagName: "details" });
    expect(mathNode.data.hProperties).toEqual({ title: "jarvis-repaired-math" });
    expect(codeNode.data).toBeUndefined();
  });
});
