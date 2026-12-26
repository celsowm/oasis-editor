import { formatChartNumber } from "@/ooxml/word/nativeChartNumberFormat.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { indexed, linearScale } from "./scales.js";
import {
  addCategories,
  addSeriesLegend,
  boxLabelAnchor,
  pushLabel,
} from "./scene.js";
import type { ChartLayoutResult } from "./types.js";

const MAX_HISTOGRAM_BINS = 1_000;
const FALLBACK_BIN_WIDTH = 5;

export interface HistogramColumn {
  label: string;
  value: number;
}

export function cleanHistogramNumber(value: number): number {
  return Number(value.toPrecision(15));
}

/** Raw bin width rounded to two significant digits, never finer than 0.01. */
function roundHistogramBinWidth(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 0;
  const step = Math.max(10 ** (Math.floor(Math.log10(raw)) - 1), 0.01);
  return Number((Math.round(raw / step) * step).toPrecision(12));
}

/** Scott's normal reference rule for the automatic histogram bin width. */
function automaticHistogramBinWidth(values: readonly number[]): number {
  const count = values.length;
  if (count < 2) return FALLBACK_BIN_WIDTH;
  let sum = 0;
  for (const value of values) sum += value;
  const mean = sum / count;
  let squares = 0;
  for (const value of values) squares += (value - mean) ** 2;
  const deviation = Math.sqrt(squares / (count - 1));
  const width = roundHistogramBinWidth((3.5 * deviation) / Math.cbrt(count));
  return width > 0 ? width : FALLBACK_BIN_WIDTH;
}

/** The inner bin of a value: binary search, the closed side deciding ties. */
function histogramBinIndex(
  edges: readonly number[],
  value: number,
  rightClosed: boolean,
): number {
  const bins = edges.length - 1;
  let low = 0;
  let high = bins - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    const end = edges[mid + 1]!;
    if (rightClosed ? value <= end : value < end) high = mid;
    else low = mid + 1;
  }
  return low;
}

export function histogramColumns(
  values: readonly (number | null)[],
  binning: ChartLayoutContext["model"]["histogram"],
  formatCode: string | undefined,
):
  | { kind: "ok"; columns: HistogramColumn[] }
  | { kind: "unsupported"; reason: string } {
  const spec = binning ?? {
    intervalClosed: "r" as const,
  };
  const finite: number[] = [];
  for (const value of values) {
    if (value !== null && Number.isFinite(value)) finite.push(value);
  }
  if (finite.length === 0) {
    return { kind: "unsupported", reason: "empty-histogram-data" };
  }
  let min = Infinity;
  let max = -Infinity;
  for (const value of finite) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!(max > min)) {
    return { kind: "unsupported", reason: "constant-histogram-data" };
  }
  const under =
    spec.underflow !== undefined && spec.underflow > min && spec.underflow < max
      ? spec.underflow
      : null;
  const over =
    spec.overflow !== undefined &&
    spec.overflow > min &&
    spec.overflow < max &&
    (under === null || spec.overflow > under)
      ? spec.overflow
      : null;
  const low = under ?? min;
  const high = over ?? max;
  if (!Number.isFinite(high - low)) {
    return { kind: "unsupported", reason: "invalid-histogram-range" };
  }
  let inner: number;
  let width: number;
  if (spec.binCount !== undefined) {
    if (spec.binCount > MAX_HISTOGRAM_BINS) {
      return { kind: "unsupported", reason: "histogram-too-many-bins" };
    }
    inner = spec.binCount - (under === null ? 0 : 1) - (over === null ? 0 : 1);
    if (inner < 1) {
      return { kind: "unsupported", reason: "invalid-histogram-binning" };
    }
    width = (high - low) / inner;
  } else {
    width = spec.binSize ?? automaticHistogramBinWidth(finite);
    const span = (high - low) / width;
    if (!(span <= MAX_HISTOGRAM_BINS)) {
      return { kind: "unsupported", reason: "histogram-too-many-bins" };
    }
    inner = Math.max(1, Math.ceil(span - 1e-9));
  }
  if (!Number.isFinite(width) || !Number.isFinite(low + inner * width)) {
    return { kind: "unsupported", reason: "invalid-histogram-binning" };
  }
  const edges: number[] = [];
  for (let index = 0; index <= inner; index += 1) {
    edges.push(cleanHistogramNumber(low + index * width));
  }
  if (spec.binCount !== undefined || over !== null) edges[inner] = high;

  const counts = new Array<number>(inner).fill(0);
  let underCount = 0;
  let overCount = 0;
  const rightClosed = spec.intervalClosed === "r";
  for (const value of finite) {
    if (under !== null && (rightClosed ? value <= under : value < under)) {
      underCount += 1;
      continue;
    }
    const last = edges[inner]!;
    if (
      inner === 0 ||
      (over !== null && (rightClosed ? value > last : value >= last))
    ) {
      overCount += 1;
      continue;
    }
    counts[histogramBinIndex(edges, value, rightClosed)]! += 1;
  }

  const text = (value: number): string => formatChartNumber(value, formatCode);
  const columns: HistogramColumn[] = [];
  if (under !== null) {
    columns.push({
      label: `${rightClosed ? "≤" : "<"} ${text(under)}`,
      value: underCount,
    });
  }
  for (let index = 0; index < inner; index += 1) {
    const from = text(edges[index]!);
    const to = text(edges[index + 1]!);
    const open = rightClosed ? index > 0 || under !== null : false;
    const closedEnd = rightClosed || (index === inner - 1 && over === null);
    columns.push({
      label: `${open ? "(" : "["}${from}, ${to}${closedEnd ? "]" : ")"}`,
      value: counts[index]!,
    });
  }
  if (over !== null || (inner === 0 && overCount > 0)) {
    columns.push({
      label: `${rightClosed ? ">" : "≥"} ${text(over ?? low)}`,
      value: overCount,
    });
  }
  return { kind: "ok", columns };
}

/** Histogram (chartEx, import-only): bin counts as contiguous columns. */
export function layoutHistogram({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("histogram-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  const raw: (number | null)[] = [];
  for (let index = 0; index < count; index += 1) {
    raw.push(data.get(index) ?? null);
  }
  const built = histogramColumns(
    raw,
    model.histogram,
    series.values.formatCode ?? model.numberFormat,
  );
  if (built.kind !== "ok") return unsupported(built.reason);
  const columns = built.columns;
  if (!columns.length) return unsupported("empty-histogram-data");
  const scale = linearScale(
    columns.map((column) => column.value),
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-histogram-scale");
  scene.ticks = scale.ticks;
  const slot = scene.plot.width / columns.length;
  const centers = columns.map(
    (_, index) => scene.plot.x + (index + 0.5) * slot,
  );
  addCategories(
    scene,
    columns.map((column) => column.label),
    centers,
  );
  addSeriesLegend(scene, model);
  const baseline = scale.position(0);
  for (const [index, column] of columns.entries()) {
    const top = scale.position(column.value);
    const box = {
      x: scene.plot.x + index * slot,
      y: Math.min(top, baseline),
      width: slot,
      height: Math.abs(baseline - top),
    };
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: index,
      box,
    });
    if (model.dataLabels?.showValue) {
      const requested = model.dataLabels.position;
      const position = requested ?? "t";
      const anchor = boxLabelAnchor(box, position);
      pushLabel(
        scene,
        model,
        series.index,
        index,
        column.value,
        anchor.x,
        anchor.y,
        position,
        requested === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}
