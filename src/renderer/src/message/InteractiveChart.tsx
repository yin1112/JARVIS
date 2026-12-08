import { useEffect, useId, useMemo, useState } from "react";
import { Slider } from "radix-ui";
import type { ChartControlSpec, ChartFrameSpec, ChartSeriesSpec, InteractiveChartSpec } from "./chartSpec";
import { useI18n } from "../i18n/I18nProvider";

const WIDTH = 720;
const HEIGHT = 360;
const PLOT = { left: 70, right: 24, top: 22, bottom: 58 };
const SERIES_CLASSES = 8;

function formatValue(value: number): string {
  const absolute = Math.abs(value);
  if ((absolute >= 10_000 || (absolute > 0 && absolute < 0.01))) return value.toExponential(2);
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
}

function nearestFrame(frames: ChartFrameSpec[] | undefined, controls: ChartControlSpec[] | undefined, values: Record<string, number>) {
  if (!frames?.length || !controls?.length) return undefined;
  let best: ChartFrameSpec | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const frame of frames) {
    const distance = controls.reduce((total, control) => total + Math.abs(frame.values[control.id] - values[control.id]) / (control.max - control.min), 0);
    if (distance < bestDistance) {
      best = frame;
      bestDistance = distance;
    }
  }
  return best;
}

function linePath(data: Array<number | null>, x: (index: number) => number, y: (value: number) => number) {
  let drawing = false;
  return data.map((value, index) => {
    if (value === null) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(value).toFixed(2)}`;
  }).join(" ");
}

function areaPath(data: Array<number | null>, x: (index: number) => number, y: (value: number) => number, baseline: number) {
  const points = data.map((value, index) => value === null ? undefined : [x(index), y(value)] as const).filter((point): point is readonly [number, number] => Boolean(point));
  if (!points.length) return "";
  return `M${points[0][0].toFixed(2)},${baseline.toFixed(2)} ${points.map(([px, py]) => `L${px.toFixed(2)},${py.toFixed(2)}`).join(" ")} L${points[points.length - 1][0].toFixed(2)},${baseline.toFixed(2)} Z`;
}

function chartBounds(series: ChartSeriesSpec[], spec: InteractiveChartSpec) {
  const values = series.flatMap((item) => item.data).filter((value): value is number => value !== null);
  let min = spec.yAxis?.min ?? Math.min(...values);
  let max = spec.yAxis?.max ?? Math.max(...values);
  if (spec.type === "bar" || spec.type === "area") {
    if (spec.yAxis?.min === undefined) min = Math.min(0, min);
    if (spec.yAxis?.max === undefined) max = Math.max(0, max);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (min === max) {
    const padding = Math.abs(min) * 0.1 || 1;
    min -= padding;
    max += padding;
  } else {
    const padding = (max - min) * 0.06;
    if (spec.yAxis?.min === undefined && min !== 0) min -= padding;
    if (spec.yAxis?.max === undefined && max !== 0) max += padding;
  }
  return { min, max };
}

export function InteractiveChart({ spec, density }: { spec: InteractiveChartSpec; density: "compact" | "comfortable" }) {
  const { t } = useI18n();
  const descriptionId = useId();
  const controlsKey = JSON.stringify(spec.controls ?? []);
  const initialValues = useMemo(() => Object.fromEntries((spec.controls ?? []).map((control) => [control.id, control.value])), [controlsKey]);
  const [controlValues, setControlValues] = useState<Record<string, number>>(initialValues);
  useEffect(() => setControlValues(initialValues), [initialValues]);

  const frame = nearestFrame(spec.frames, spec.controls, controlValues);
  const xAxis = frame?.xAxis ?? spec.xAxis;
  const series = frame?.series ?? spec.series;
  const bounds = chartBounds(series, spec);
  const plotWidth = WIDTH - PLOT.left - PLOT.right;
  const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;
  const pointCount = xAxis.categories.length;
  const x = (index: number) => PLOT.left + (spec.type === "bar"
    ? ((index + 0.5) / pointCount) * plotWidth
    : pointCount <= 1 ? plotWidth / 2 : (index / (pointCount - 1)) * plotWidth);
  const y = (value: number) => PLOT.top + ((bounds.max - value) / (bounds.max - bounds.min)) * plotHeight;
  const baseline = y(Math.min(bounds.max, Math.max(bounds.min, 0)));
  const ticks = Array.from({ length: 5 }, (_, index) => bounds.max - ((bounds.max - bounds.min) * index) / 4);
  const labelEvery = Math.max(1, Math.ceil(pointCount / (density === "compact" ? 6 : 10)));
  const accessibleLabel = spec.title ?? t("chart.interactive");

  return (
    <figure className={`m__chart m__chart--${density} nodrag nowheel`} aria-label={accessibleLabel} aria-describedby={spec.description ? descriptionId : undefined}>
      {(spec.title || spec.description) && <figcaption className="m__chart-caption">
        {spec.title && <strong>{spec.title}</strong>}
        {spec.description && <span id={descriptionId}>{spec.description}</span>}
      </figcaption>}
      <div className="m__chart-plot">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={accessibleLabel} preserveAspectRatio="xMidYMid meet">
          <g className="m__chart-grid" aria-hidden="true">
            {ticks.map((tick) => <g key={tick}>
              <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={y(tick)} y2={y(tick)} />
              <text x={PLOT.left - 10} y={y(tick)}>{formatValue(tick)}</text>
            </g>)}
            <line className="m__chart-axis" x1={PLOT.left} x2={PLOT.left} y1={PLOT.top} y2={HEIGHT - PLOT.bottom} />
            <line className="m__chart-axis" x1={PLOT.left} x2={WIDTH - PLOT.right} y1={HEIGHT - PLOT.bottom} y2={HEIGHT - PLOT.bottom} />
            {xAxis.categories.map((category, index) => index % labelEvery === 0 || index === pointCount - 1 ? (
              <text className="m__chart-x-label" key={`${String(category)}-${index}`} x={x(index)} y={HEIGHT - PLOT.bottom + 22}>{String(category)}</text>
            ) : null)}
            {xAxis.label && <text className="m__chart-axis-label" x={PLOT.left + plotWidth / 2} y={HEIGHT - 8}>{xAxis.label}</text>}
            {spec.yAxis?.label && <text className="m__chart-axis-label" transform={`translate(15 ${PLOT.top + plotHeight / 2}) rotate(-90)`}>{spec.yAxis.label}</text>}
          </g>

          {spec.type === "bar" ? series.map((item, seriesIndex) => {
            const bucket = plotWidth / Math.max(1, pointCount);
            const groupWidth = bucket * 0.72;
            const barWidth = Math.max(1, groupWidth / series.length);
            return <g className={`m__chart-series m__chart-series--${seriesIndex % SERIES_CLASSES}`} key={item.name}>
              {item.data.map((value, index) => {
                if (value === null) return null;
                const categoryCenter = PLOT.left + bucket * (index + 0.5);
                const barX = categoryCenter - groupWidth / 2 + seriesIndex * barWidth;
                const valueY = y(value);
                return <rect key={index} x={barX} y={Math.min(valueY, baseline)} width={Math.max(1, barWidth - 2)} height={Math.max(1, Math.abs(baseline - valueY))} rx="2"><title>{`${item.name} · ${xAxis.categories[index]}: ${formatValue(value)}`}</title></rect>;
              })}
            </g>;
          }) : series.map((item, seriesIndex) => {
            const path = linePath(item.data, x, y);
            const className = `m__chart-series m__chart-series--${seriesIndex % SERIES_CLASSES}`;
            return <g className={className} key={item.name}>
              {spec.type === "area" && <path className="m__chart-area" d={areaPath(item.data, x, y, baseline)} />}
              {spec.type !== "scatter" && <path className="m__chart-line" d={path} />}
              {item.data.map((value, index) => value === null ? null : <circle className="m__chart-point" key={index} cx={x(index)} cy={y(value)} r={spec.type === "scatter" ? 5 : 3}><title>{`${item.name} · ${xAxis.categories[index]}: ${formatValue(value)}`}</title></circle>)}
            </g>;
          })}
        </svg>
      </div>

      {series.length > 1 && <div className="m__chart-legend" aria-label={t("chart.legend")}>
        {series.map((item, index) => <span key={item.name} className={`m__chart-legend-item m__chart-series--${index % SERIES_CLASSES}`}><i aria-hidden="true" />{item.name}</span>)}
      </div>}

      {spec.controls?.length ? <div className="m__chart-controls">
        {spec.controls.map((control) => {
          const value = controlValues[control.id] ?? control.value;
          return <div className="m__chart-control" key={control.id}>
            <div className="m__chart-control-head"><label htmlFor={`${descriptionId}-${control.id}`}>{control.label}</label><output>{formatValue(value)}{control.unit ?? ""}</output></div>
            <Slider.Root
              id={`${descriptionId}-${control.id}`}
              className="m__chart-slider"
              min={control.min}
              max={control.max}
              step={control.step}
              value={[value]}
              aria-label={control.label}
              onValueChange={([next]) => {
                if (next !== undefined) setControlValues((current) => ({ ...current, [control.id]: next }));
              }}
            >
              <Slider.Track className="m__chart-slider-track"><Slider.Range className="m__chart-slider-range" /></Slider.Track>
              <Slider.Thumb className="m__chart-slider-thumb" aria-label={control.label} />
            </Slider.Root>
            <div className="m__chart-control-bounds" aria-hidden="true"><span>{formatValue(control.min)}{control.unit ?? ""}</span><span>{formatValue(control.max)}{control.unit ?? ""}</span></div>
          </div>;
        })}
      </div> : null}
    </figure>
  );
}
