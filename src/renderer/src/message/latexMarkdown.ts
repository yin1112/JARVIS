/**
 * Compatibility adapter for explicit ChatGPT-style LaTeX delimiters.
 * Streamdown's math plugin consumes $...$ and $$...$$; this adapter only
 * translates closed \\(...\\) and \\[...\\] pairs outside Markdown code.
 * It never guesses whether prose punctuation contains mathematics.
 */
export function normalizeLatexMarkdown(markdown: string) {
  const segments = markdown.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g);
  return segments.map((segment, index) => {
    if (index % 2 === 1) return segment;
    return segment
      .replace(/\\\[([\s\S]*?)\\\]/g, (_match, value: string) => `\n$$\n${value.trim()}\n$$\n`)
      .replace(/\\\(([^\n]*?)\\\)/g, (_match, value: string) => `$${value.trim()}$`);
  }).join("");
}
