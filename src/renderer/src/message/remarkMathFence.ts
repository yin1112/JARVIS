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

const EXPLICIT_MATH_LANGUAGES = new Set(["math", "latex", "tex", "katex"]);
const PLAIN_TEXT_LANGUAGES = new Set(["text", "txt", "plaintext"]);
const MAX_EXPLICIT_FORMULA_LENGTH = 20_000;
const MAX_GUESSED_FORMULA_LENGTH = 1_200;
const MAX_GUESSED_FORMULA_LINES = 16;

export function hasOuterMathDelimiters(value: string) {
  const trimmed = value.trim();
  return /^(?:\$\$[\s\S]*\$\$|\\\[[\s\S]*\\\]|\$[^$\n]+\$|\\\([^\n]+\\\))$/.test(trimmed);
}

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
  const explicitlyDelimited = hasOuterMathDelimiters(value);
  const formula = unwrapMathDelimiters(value);
  if (!formula || formula.length > MAX_EXPLICIT_FORMULA_LENGTH) return undefined;
  if (EXPLICIT_MATH_LANGUAGES.has(normalizedLanguage)) return formula;

  // An unlabeled fence containing explicit math delimiters is unambiguous.
  if (!normalizedLanguage && explicitlyDelimited) return formula;
  if (!PLAIN_TEXT_LANGUAGES.has(normalizedLanguage)) return undefined;
  if (explicitlyDelimited) return formula;
  if (formula.length > MAX_GUESSED_FORMULA_LENGTH || formula.split("\n").length > MAX_GUESSED_FORMULA_LINES) return undefined;

  const hasRelation = /(?:={1,2}|≠|≈|≃|≤|≥|≡|∝|∈|∉|⊂|⊆|→|↦|<|>)/.test(formula);
  const hasTexStructure = /\\(?:frac|dfrac|tfrac|sum|prod|int|oint|lim|sqrt|begin|end|operatorname|mathrm|mathbf|mathbb|mathcal|nabla|partial|left|right|overline|underline|vec|hat|dot|log|sin|cos|tan|exp|min|max|argmin|argmax)\b/.test(formula);
  const hasScriptStructure = /(?:[A-Za-z0-9)\]}]|\\[A-Za-z]+)[_^](?:[A-Za-z0-9]|\{[^\n{}]+\})/.test(formula);
  const hasUnicodeMath = /[α-ωΑ-Ω∑∏∫√∞±×÷·∂∇]/.test(formula) && /[+\-*/^_=≠≈≤≥<>]/.test(formula);
  const hasMathSignal = hasRelation || hasTexStructure || hasScriptStructure || hasUnicodeMath;

  const hasCodeSignal = /(?:https?:\/\/|=>|===|!==|&&|\|\||;\s*$|\b(?:const|let|var|function|class|import|export|return|if|else|while|for|console|def|print|SELECT|INSERT|UPDATE|DELETE)\b)/i.test(formula);
  const hasMarkupSignal = /^\s*(?:[{[]\s*["']|<\/?[A-Za-z]|#{1,6}\s|[-*+]\s+)/m.test(formula);
  const hasBareCjkProse = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(formula);
  const proseWords = formula.match(/[A-Za-z]{4,}/g)?.length ?? 0;
  if (!hasMathSignal || hasCodeSignal || hasMarkupSignal || hasBareCjkProse || proseWords > 3) return undefined;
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
