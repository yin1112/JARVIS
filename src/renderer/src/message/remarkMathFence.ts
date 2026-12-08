type AstNode = {
  type?: string;
  lang?: string | null;
  value?: string;
  data?: {
    hProperties?: Record<string, unknown>;
    [key: string]: unknown;
  };
  children?: AstNode[];
};

const EXPLICIT_MATH_LANGUAGES = new Set(["math", "latex", "tex"]);
const PLAIN_TEXT_LANGUAGES = new Set(["text", "txt", "plaintext"]);

export function unwrapMathDelimiters(value: string) {
  const trimmed = value.trim();
  const display = trimmed.match(/^(?:\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\])$/);
  const inline = trimmed.match(/^(?:\$([^$\n]*?)\$|\\\(([^\n]*?)\\\))$/);
  return (display?.[1] ?? display?.[2] ?? inline?.[1] ?? inline?.[2] ?? trimmed).trim();
}

/**
 * Returns a normalized formula only when a fenced code node is very likely to
 * be model-misclassified mathematics. Ordinary source/prose remains code.
 */
export function fencedMathFormula(language: string | null | undefined, value: string) {
  const normalizedLanguage = (language ?? "").trim().toLowerCase();
  const formula = unwrapMathDelimiters(value);
  if (!formula || formula.length > 600 || formula.split("\n").length > 8) return undefined;
  if (EXPLICIT_MATH_LANGUAGES.has(normalizedLanguage)) return formula;
  if (!PLAIN_TEXT_LANGUAGES.has(normalizedLanguage)) return undefined;

  const hasEquationSignal = /(?:[=≠≈≤≥<>]|\\(?:frac|sum|prod|int|lim|sqrt|begin|operatorname|mathbb|mathcal|nabla|partial)\b)/.test(formula);
  const hasCodeOrProseSignal = /(?:https?:\/\/|[;{}]|\b(?:const|let|var|function|return|class|import|from)\b)/i.test(formula);
  const proseWords = formula.match(/[A-Za-z]{4,}/g)?.length ?? 0;
  if (!hasEquationSignal || hasCodeOrProseSignal || proseWords > 2) return undefined;
  return formula;
}

/**
 * Remark transformer that promotes complete fenced-code AST nodes instead of
 * rewriting raw Markdown. The React renderer can then offer a reversible
 * formula/source view while preserving all non-math fences.
 */
export function remarkRepairMathFences() {
  return (tree: AstNode) => {
    const visit = (node: AstNode) => {
      if (node.type === "code" && typeof node.value === "string") {
        const formula = fencedMathFormula(node.lang, node.value);
        if (formula !== undefined) {
          node.type = "math";
          node.value = formula;
          delete node.lang;
          node.data = {
            ...node.data,
            hName: "div",
            hChildren: [
              {
                type: "element",
                tagName: "pre",
                properties: {},
                children: [{
                  type: "element",
                  tagName: "code",
                  properties: { className: ["language-math", "math-display"] },
                  children: [{ type: "text", value: formula }],
                }],
              },
              {
                type: "element",
                tagName: "details",
                properties: {},
                children: [
                  { type: "element", tagName: "summary", properties: {}, children: [{ type: "text", value: "查看源码" }] },
                  { type: "element", tagName: "pre", properties: { title: "jarvis-math-source" }, children: [{ type: "element", tagName: "code", properties: {}, children: [{ type: "text", value: formula }] }] },
                ],
              },
            ],
            hProperties: {
              ...node.data?.hProperties,
              title: "jarvis-repaired-math",
            },
          };
        }
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
