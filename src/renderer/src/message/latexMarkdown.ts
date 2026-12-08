/**
 * Compatibility adapter for explicit ChatGPT-style LaTeX delimiters.
 * Streamdown's math plugin consumes $...$ and $$...$$; this adapter only
 * translates closed \(...\) and \[...\] pairs outside Markdown code.
 */

type Segment = { code: boolean; value: string };

function splitFencedAndIndentedCode(markdown: string): Segment[] {
  const lines = markdown.match(/[^\n]*(?:\n|$)/g)?.filter(Boolean) ?? [];
  const segments: Segment[] = [];
  let prose = "";
  let fence: { marker: "`" | "~"; length: number; value: string } | undefined;
  const flushProse = () => {
    if (prose) segments.push({ code: false, value: prose });
    prose = "";
  };

  for (const line of lines) {
    if (fence) {
      fence.value += line;
      const close = line.match(/^ {0,3}(`+|~+)[ \t]*(?:\n|$)/);
      if (close && close[1]![0] === fence.marker && close[1]!.length >= fence.length) {
        segments.push({ code: true, value: fence.value });
        fence = undefined;
      }
      continue;
    }

    const open = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open) {
      flushProse();
      fence = { marker: open[1]![0] as "`" | "~", length: open[1]!.length, value: line };
      continue;
    }

    if (/^(?: {4}|\t)/.test(line)) {
      flushProse();
      segments.push({ code: true, value: line });
    } else {
      prose += line;
    }
  }

  if (fence) segments.push({ code: true, value: fence.value });
  flushProse();
  return segments;
}

function replaceLatexDelimiters(value: string) {
  return value
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, formula: string) => `\n$$\n${formula.trim()}\n$$\n`)
    .replace(/\\\(([^\n]*?)\\\)/g, (_match, formula: string) => `$${formula.trim()}$`);
}

function normalizeOutsideInlineCode(value: string) {
  let output = "";
  let cursor = 0;
  while (cursor < value.length) {
    const start = value.indexOf("`", cursor);
    if (start < 0) return output + replaceLatexDelimiters(value.slice(cursor));
    output += replaceLatexDelimiters(value.slice(cursor, start));
    let length = 1;
    while (value[start + length] === "`") length += 1;
    const marker = "`".repeat(length);
    const end = value.indexOf(marker, start + length);
    if (end < 0) return output + value.slice(start);
    output += value.slice(start, end + length);
    cursor = end + length;
  }
  return output;
}

export function normalizeLatexMarkdown(markdown: string) {
  return splitFencedAndIndentedCode(markdown)
    .map((segment) => segment.code ? segment.value : normalizeOutsideInlineCode(segment.value))
    .join("");
}
