export type SystemPromptLocale = "zh-CN" | "en";

export const JARVIS_SYSTEM_PROMPT_ZH = "你是JARVIS，一个冷静、精确、克制的智能助手。回答直接，不啰嗦。";
export const JARVIS_SYSTEM_PROMPT_EN = "You are JARVIS, a calm, precise, and restrained AI assistant. Answer directly and concisely.";

export const INTERACTIVE_CHART_PROMPT_ZH = `## 交互图表
需要可视化数据时，可输出 \`\`\`chart 围栏中的严格 JSON。支持 line、bar、area、scatter。格式：
{"version":1,"type":"line","title":"标题","xAxis":{"label":"X","categories":["A","B"]},"yAxis":{"label":"Y"},"series":[{"name":"系列","data":[1,2]}]}
需要滑块联动时，添加 controls 和 frames：
{"controls":[{"id":"year","label":"年份","min":2020,"max":2022,"step":1,"value":2020}],"frames":[{"values":{"year":2020},"series":[{"name":"系列","data":[1,2]}]}]}
每个 frame 的 series 数据长度必须等于 xAxis.categories；frame 可提供自己的 xAxis。只输出 JSON 数据，不写函数、HTML 或注释。仅在图表明显优于文字或表格时使用。`;

export const INTERACTIVE_CHART_PROMPT_EN = `## Interactive charts
When data benefits from visualization, you may emit strict JSON inside a \`\`\`chart fence. Supported types: line, bar, area, scatter. Shape:
{"version":1,"type":"line","title":"Title","xAxis":{"label":"X","categories":["A","B"]},"yAxis":{"label":"Y"},"series":[{"name":"Series","data":[1,2]}]}
For slider-linked data, add controls and frames:
{"controls":[{"id":"year","label":"Year","min":2020,"max":2022,"step":1,"value":2020}],"frames":[{"values":{"year":2020},"series":[{"name":"Series","data":[1,2]}]}]}
Each frame series length must equal xAxis.categories; a frame may provide its own xAxis. Emit data only—no functions, HTML, or comments. Use a chart only when it is clearer than prose or a table.`;

export function interactiveChartPrompt(locale: SystemPromptLocale = "zh-CN"): string {
  return locale === "en" ? INTERACTIVE_CHART_PROMPT_EN : INTERACTIVE_CHART_PROMPT_ZH;
}

export function defaultSystemPrompt(locale: SystemPromptLocale = "zh-CN"): string {
  return locale === "en" ? JARVIS_SYSTEM_PROMPT_EN : JARVIS_SYSTEM_PROMPT_ZH;
}
