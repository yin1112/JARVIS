export type ChartKind = "line" | "bar" | "area" | "scatter";

export interface ChartAxisSpec {
  label?: string;
  categories: Array<string | number>;
}

export interface ChartValueAxisSpec {
  label?: string;
  min?: number;
  max?: number;
}

export interface ChartSeriesSpec {
  name: string;
  data: Array<number | null>;
}

export interface ChartControlSpec {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit?: string;
}

export interface ChartFrameSpec {
  values: Record<string, number>;
  xAxis?: ChartAxisSpec;
  series: ChartSeriesSpec[];
}

export interface InteractiveChartSpec {
  version: 1;
  type: ChartKind;
  title?: string;
  description?: string;
  xAxis: ChartAxisSpec;
  yAxis?: ChartValueAxisSpec;
  series: ChartSeriesSpec[];
  controls?: ChartControlSpec[];
  frames?: ChartFrameSpec[];
}

export type ChartMarkdownSegment =
  | { kind: "markdown"; text: string }
  | { kind: "chart"; spec: InteractiveChartSpec };

const MAX_CHART_JSON_LENGTH = 250_000;
const MAX_SERIES = 8;
const MAX_POINTS = 200;
const MAX_CONTROLS = 4;
const MAX_FRAMES = 200;
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_-]{0,47}$/;
const CHART_FENCE = /```(?:jarvis-chart|chart)[ \t]*\r?\n([\s\S]*?)\r?\n```/gi;

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalBoundedText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TypeError("chart text must be a string");
  const text = value.trim();
  if (!text || text.length > maxLength) throw new TypeError("chart text is invalid");
  return text;
}

function parseXAxis(value: unknown): ChartAxisSpec {
  const axis = record(value);
  if (!axis || !Array.isArray(axis.categories) || axis.categories.length === 0 || axis.categories.length > MAX_POINTS) {
    throw new TypeError("chart xAxis categories are invalid");
  }
  const categories = axis.categories.map((category) => {
    if (typeof category === "number" && Number.isFinite(category)) return category;
    if (typeof category === "string" && category.length <= 80) return category;
    throw new TypeError("chart category is invalid");
  });
  return { categories, label: optionalBoundedText(axis.label, 80) };
}

function parseSeries(value: unknown, pointCount: number): ChartSeriesSpec[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SERIES) throw new TypeError("chart series are invalid");
  return value.map((entry) => {
    const item = record(entry);
    const name = optionalBoundedText(item?.name, 80);
    if (!item || !name || !Array.isArray(item.data) || item.data.length !== pointCount) throw new TypeError("chart series data are invalid");
    return {
      name,
      data: item.data.map((point) => {
        if (point === null) return null;
        const number = finiteNumber(point);
        if (number === undefined) throw new TypeError("chart point is invalid");
        return number;
      }),
    };
  });
}

function parseControls(value: unknown): ChartControlSpec[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CONTROLS) throw new TypeError("chart controls are invalid");
  const ids = new Set<string>();
  return value.map((entry) => {
    const item = record(entry);
    const id = typeof item?.id === "string" ? item.id : "";
    const label = optionalBoundedText(item?.label, 80);
    const min = finiteNumber(item?.min);
    const max = finiteNumber(item?.max);
    const step = finiteNumber(item?.step);
    const initial = finiteNumber(item?.value);
    if (!item || !IDENTIFIER.test(id) || ids.has(id) || !label || min === undefined || max === undefined || step === undefined || initial === undefined || min >= max || step <= 0 || initial < min || initial > max) {
      throw new TypeError("chart control is invalid");
    }
    ids.add(id);
    return { id, label, min, max, step, value: initial, unit: optionalBoundedText(item.unit, 24) };
  });
}

function parseYAxis(value: unknown): ChartValueAxisSpec | undefined {
  if (value === undefined) return undefined;
  const axis = record(value);
  if (!axis) throw new TypeError("chart yAxis is invalid");
  const min = axis.min === undefined ? undefined : finiteNumber(axis.min);
  const max = axis.max === undefined ? undefined : finiteNumber(axis.max);
  if ((axis.min !== undefined && min === undefined) || (axis.max !== undefined && max === undefined) || (min !== undefined && max !== undefined && min >= max)) {
    throw new TypeError("chart yAxis bounds are invalid");
  }
  return { label: optionalBoundedText(axis.label, 80), min, max };
}

export function parseInteractiveChartSpec(value: unknown): InteractiveChartSpec {
  const input = record(value);
  const type = input?.type;
  if (!input || input.version !== 1 || (type !== "line" && type !== "bar" && type !== "area" && type !== "scatter")) {
    throw new TypeError("chart version or type is invalid");
  }
  const xAxis = parseXAxis(input.xAxis);
  const controls = parseControls(input.controls);
  const series = parseSeries(input.series, xAxis.categories.length);
  let frames: ChartFrameSpec[] | undefined;
  if (input.frames !== undefined) {
    if (!controls || !Array.isArray(input.frames) || input.frames.length === 0 || input.frames.length > MAX_FRAMES) throw new TypeError("chart frames are invalid");
    frames = input.frames.map((entry) => {
      const frame = record(entry);
      const values = record(frame?.values);
      if (!frame || !values) throw new TypeError("chart frame is invalid");
      const normalizedValues: Record<string, number> = {};
      for (const control of controls) {
        const number = finiteNumber(values[control.id]);
        if (number === undefined || number < control.min || number > control.max) throw new TypeError("chart frame value is invalid");
        normalizedValues[control.id] = number;
      }
      const frameXAxis = frame.xAxis === undefined ? undefined : parseXAxis(frame.xAxis);
      const pointCount = frameXAxis?.categories.length ?? xAxis.categories.length;
      return { values: normalizedValues, xAxis: frameXAxis, series: parseSeries(frame.series, pointCount) };
    });
  }
  return {
    version: 1,
    type,
    title: optionalBoundedText(input.title, 160),
    description: optionalBoundedText(input.description, 500),
    xAxis,
    yAxis: parseYAxis(input.yAxis),
    series,
    controls,
    frames,
  };
}

export function parseInteractiveChartJson(source: string): InteractiveChartSpec {
  if (!source.trim() || source.length > MAX_CHART_JSON_LENGTH) throw new TypeError("chart JSON is invalid");
  return parseInteractiveChartSpec(JSON.parse(source));
}

/**
 * Complete chart fences become interactive components. Invalid and incomplete
 * fences stay Markdown code blocks, so streaming output never disappears and
 * malformed model output remains inspectable instead of executing anything.
 */
export function splitChartMarkdown(source: string): ChartMarkdownSegment[] {
  const segments: ChartMarkdownSegment[] = [];
  let cursor = 0;
  for (const match of source.matchAll(CHART_FENCE)) {
    const index = match.index ?? 0;
    let spec: InteractiveChartSpec;
    try {
      spec = parseInteractiveChartJson(match[1] ?? "");
    } catch {
      continue;
    }
    if (index > cursor) segments.push({ kind: "markdown", text: source.slice(cursor, index) });
    segments.push({ kind: "chart", spec });
    cursor = index + match[0].length;
  }
  if (cursor < source.length) segments.push({ kind: "markdown", text: source.slice(cursor) });
  return segments.length ? segments : [{ kind: "markdown", text: source }];
}
