import { describe, expect, it } from "vitest";
import { parseInteractiveChartSpec, splitChartMarkdown } from "./chartSpec";

const spec = {
  version: 1,
  type: "line",
  title: "Revenue",
  xAxis: { categories: ["Q1", "Q2"] },
  series: [{ name: "Actual", data: [10, 12] }],
  controls: [{ id: "year", label: "Year", min: 2023, max: 2024, step: 1, value: 2023 }],
  frames: [
    { values: { year: 2023 }, series: [{ name: "Actual", data: [10, 12] }] },
    { values: { year: 2024 }, series: [{ name: "Actual", data: [14, 18] }] },
  ],
};

describe("interactive chart specification", () => {
  it("parses bounded chart data and slider frames", () => {
    expect(parseInteractiveChartSpec(spec)).toMatchObject({ type: "line", title: "Revenue" });
  });

  it("splits complete chart fences while preserving surrounding Markdown", () => {
    const source = `Before\n\n\`\`\`chart\n${JSON.stringify(spec)}\n\`\`\`\n\nAfter`;
    const segments = splitChartMarkdown(source);
    expect(segments.map((segment) => segment.kind)).toEqual(["markdown", "chart", "markdown"]);
    expect(segments[0]).toMatchObject({ text: "Before\n\n" });
    expect(segments[2]).toMatchObject({ text: "\n\nAfter" });
  });

  it("leaves malformed or incomplete fences as inspectable Markdown", () => {
    const malformed = "```chart\n{not json}\n```";
    const incomplete = `\`\`\`chart\n${JSON.stringify(spec)}`;
    expect(splitChartMarkdown(malformed)).toEqual([{ kind: "markdown", text: malformed }]);
    expect(splitChartMarkdown(incomplete)).toEqual([{ kind: "markdown", text: incomplete }]);
  });

  it("rejects executable-looking and unbounded data instead of accepting arbitrary options", () => {
    expect(() => parseInteractiveChartSpec({ ...spec, type: "custom", script: "alert(1)" })).toThrow();
    expect(() => parseInteractiveChartSpec({ ...spec, xAxis: { categories: Array.from({ length: 201 }, (_, index) => index) }, series: [{ name: "x", data: Array(201).fill(1) }] })).toThrow();
  });
});
