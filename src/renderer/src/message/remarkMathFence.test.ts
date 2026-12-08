import { describe, expect, it } from "vitest";
import { fencedMathFormula, remarkRepairMathFences, unwrapMathDelimiters } from "./remarkMathFence";

describe("remarkRepairMathFences", () => {
  it("recognizes explicit math fences and high-confidence text equations", () => {
    expect(fencedMathFormula("latex", String.raw`\frac{a}{b}=c`)).toBe(String.raw`\frac{a}{b}=c`);
    expect(fencedMathFormula("text", "L(x)=0")).toBe("L(x)=0");
    expect(unwrapMathDelimiters(String.raw`\[x^2=1\]`)).toBe("x^2=1");
  });

  it("rejects prose, source code, large blocks and unrelated languages", () => {
    expect(fencedMathFormula("text", "This is an ordinary sentence.")).toBeUndefined();
    expect(fencedMathFormula("text", "const result = left === right;")).toBeUndefined();
    expect(fencedMathFormula("ts", "L(x)=0")).toBeUndefined();
    expect(fencedMathFormula("text", "x=" + "1".repeat(601))).toBeUndefined();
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
