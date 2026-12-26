import {
  isValidValueAxisScale,
  NATIVE_CHART_MAX_POINTS,
} from "@/ooxml/word/nativeChartModel.js";
import {
  formatChartDate,
  formatChartNumber,
  isDateFormatCode,
} from "@/ooxml/word/nativeChartNumberFormat.js";
import type {
  NativeChartValueAxisScale,
  ChartCache,
  ChartLabelPosition,
  ChartSeriesModel,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";

export interface ChartXY {
  x: number;
  y: number;
}

export interface ChartBox extends ChartXY {
  width: number;
  height: number;
}

export type ChartMarkerShape = "circle" | "diamond" | "x";

/** Optional paint overrides carried by chartEx box-and-whisker primitives. */
export interface ChartPrimitiveStyle {
  /** `undefined` resolves to the series colour; `null` suppresses the fill. */
  fillColor?: string | null;
  /** `undefined` resolves to the series colour; `null` suppresses the stroke. */
  strokeColor?: string | null;
  /** Darken the resolved stroke colour by this factor (default line shade). */
  strokeShade?: number;
  /** Stroke width in scene pixels. */
  strokeWidth?: number;
  /** Semantic mark role (used by box-and-whisker charts). */
  role?: string;
}

export type ChartPrimitive =
  | ({
      kind: "rect";
      box: ChartBox;
      series: number;
      point: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "line";
      from: ChartXY;
      to: ChartXY;
      series: number;
      point?: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "polygon";
      points: ChartXY[];
      series: number;
    } & ChartPrimitiveStyle)
  | ({
      kind: "marker";
      center: ChartXY;
      radius: number;
      series: number;
      point: number;
      shape?: ChartMarkerShape;
    } & ChartPrimitiveStyle)
  | ({
      kind: "sector";
      center: ChartXY;
      radius: number;
      innerRadius: number;
      startAngle: number;
      endAngle: number;
      series: number;
      point: number;
    } & ChartPrimitiveStyle);

export interface ChartDataLabelAnchor {
  series: number;
  point: number;
  /** Original data value (not the stacked/percent normalized share). */
  value: number;
  x: number;
  y: number;
  position: ChartLabelPosition;
  inside?: boolean;
  /** Per-label number format (chartEx box-and-whisker). */
  formatCode?: string;
  /** Per-label gap from the anchor in scene pixels. */
  gap?: number;
  /** Per-label cap for the bottom of the label box in scene pixels. */
  maxBottom?: number;
  /** Label is configured per series instead of by model.dataLabels. */
  independent?: boolean;
}

export interface ChartScene {
  bounds: ChartBox;
  plot: ChartBox;
  title?: string;
  orientation: "vertical" | "horizontal" | "radial";
  ticks: { value: number; position: number }[];
  /** Numeric horizontal axis ticks for scatter charts. */
  xTicks?: { value: number; position: number }[];
  /** Secondary value-axis ticks of a combo chart (right side, vertical). */
  secondaryTicks?: { value: number; position: number }[];
  /** Radar: spoke ends with their category text, plus ring polygons. */
  radar?: {
    center: ChartXY;
    spokes: { index: number; end: ChartXY; angle: number; text: string }[];
    rings: { value: number; points: ChartXY[] }[];
  };
  categories: { index: number; text: string; position: number }[];
  legend: { series: number; point?: number; text: string }[];
  primitives: ChartPrimitive[];
  dataLabels: ChartDataLabelAnchor[];
}

export type ChartLayoutResult =
  | { kind: "scene"; scene: ChartScene }
  | { kind: "unsupported"; reason: string };

const MAX_CATEGORIES = 512;
const MAX_POINTS = 4096;
const TAU = Math.PI * 2;

function unsupported(reason: string): ChartLayoutResult {
  return { kind: "unsupported", reason };
}

function extent<T>(cache: ChartCache<T> | undefined): number {
  let length = cache?.count ?? 0;
  for (const point of cache?.points ?? []) {
    if (!Number.isInteger(point.index) || point.index < 0) return Infinity;
    length = Math.max(length, point.index + 1);
  }
  return length;
}

function indexed<T>(cache: ChartCache<T> | undefined): Map<number, T | null> {
  return new Map(cache?.points.map((point) => [point.index, point.value]));
}

/** Category labels; numeric categories with a date code render as dates. */
function categoryLabels(
  cache: ChartCache<string> | undefined,
): Map<number, string | null> {
  const map = indexed(cache);
  const code = cache?.formatCode;
  if (!code || !isDateFormatCode(code)) return map;
  for (const [index, value] of map) {
    if (value == null || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) continue;
    const text = formatChartDate(Number(value), code);
    if (text !== undefined) map.set(index, text);
  }
  return map;
}

/**
 * Category-axis centres. A date axis (line charts) spaces points by their
 * serial value over a one-day base unit; otherwise slots are even.
 */
function categoryCenters(
  model: NativeChartModel,
  count: number,
  start: number,
  length: number,
): number[] {
  const even = (): number[] =>
    Array.from(
      { length: count },
      (_, index) => start + ((index + 0.5) * length) / count,
    );
  if (!model.dateAxis || model.kind !== "lineChart" || count < 2) return even();
  const cache = model.series[0]?.categories;
  const serials = Array.from({ length: count }, (_, index) => {
    const raw = indexed(cache).get(index);
    return raw != null && /^-?\d+(?:\.\d+)?$/.test(raw.trim())
      ? Math.floor(Number(raw))
      : undefined;
  });
  if (!serials.every((serial): serial is number => serial !== undefined))
    return even();
  const low = Math.min(...serials);
  const span = Math.max(...serials) - low + 1;
  return serials.map(
    (serial) => start + ((serial - low + 0.5) * length) / span,
  );
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

interface LinearScale {
  position: (value: number) => number;
  ticks: { value: number; position: number }[];
  min: number;
  max: number;
}

/**
 * Logarithmic value axis. Every plotted value must be strictly positive;
 * otherwise the chart is not laid out rather than drawn inaccurately.
 */
function logScale(
  values: number[],
  horizontal: boolean,
  plot: ChartBox,
  fixed: NativeChartValueAxisScale,
): LinearScale | undefined {
  const base = fixed.logBase!;
  if (!values.length || values.some((v) => !(v > 0))) return undefined;
  const lg = (v: number): number => Math.log(v) / Math.log(base);
  const dataLo = Math.min(...values);
  const dataHi = Math.max(...values);
  const lo = fixed.min ?? base ** Math.floor(lg(dataLo) + 1e-9);
  let hi = fixed.max ?? base ** Math.ceil(lg(dataHi) - 1e-9);
  if (!(lo < hi)) hi = lo * base;
  const span = lg(hi) - lg(lo);
  if (!Number.isFinite(span) || span <= 0) return undefined;
  const position = (value: number): number => {
    const f = (lg(Math.max(value, Number.MIN_VALUE)) - lg(lo)) / span;
    return horizontal
      ? plot.x + f * plot.width
      : plot.y + (1 - f) * plot.height;
  };
  const ticks: number[] = [];
  for (
    let e = Math.ceil(lg(lo) - 1e-9);
    base ** e <= hi * (1 + 1e-9) && ticks.length < 64;
    e += 1
  )
    ticks.push(base ** e);
  return {
    position,
    ticks: ticks.map((value) => ({ value, position: position(value) })),
    min: lo,
    max: hi,
  };
}

/**
 * Normalize by the largest magnitude before computing the domain so opposite
 * finite extremes cannot overflow. `includeZero` keeps the zero baseline for
 * bar/area charts; scatter axes use their own data extent.
 */
function linearScale(
  values: number[],
  horizontal: boolean,
  plot: ChartBox,
  includeZero: boolean,
  fixed?: NativeChartValueAxisScale,
): LinearScale | undefined {
  let magnitude = 0;
  for (const value of values) magnitude = Math.max(magnitude, Math.abs(value));
  if (magnitude === 0) magnitude = 1;
  let low = includeZero ? 0 : Infinity;
  let high = includeZero ? 0 : -Infinity;
  for (const value of values) {
    const normalized = value / magnitude;
    low = Math.min(low, normalized);
    high = Math.max(high, normalized);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return undefined;
  if (low === high) {
    if (low === 0) {
      high = 1;
    } else {
      low -= 1;
      high += 1;
    }
  }
  if (fixed?.logBase !== undefined && isValidValueAxisScale(fixed)) {
    return logScale(values, horizontal, plot, fixed);
  }
  if (fixed && isValidValueAxisScale(fixed)) {
    const lo = fixed.min ?? low * magnitude;
    const hi = fixed.max ?? high * magnitude;
    if (lo < hi) {
      low = lo / magnitude;
      high = hi / magnitude;
      if (fixed.majorUnit) {
        const unit = fixed.majorUnit;
        const count = Math.floor((hi - lo) / unit + 1e-9);
        const fixedPosition = (value: number): number => {
          const f = (value - lo) / (hi - lo);
          return horizontal
            ? plot.x + f * plot.width
            : plot.y + (1 - f) * plot.height;
        };
        const stepped = Array.from(
          { length: count + 1 },
          (_, i) => lo + i * unit,
        );
        return {
          position: fixedPosition,
          ticks: stepped.map((value) => ({
            value,
            position: fixedPosition(value),
          })),
          min: lo,
          max: hi,
        };
      }
    }
  }
  const position = (value: number): number => {
    const fraction = (value / magnitude - low) / (high - low);
    return horizontal
      ? plot.x + fraction * plot.width
      : plot.y + (1 - fraction) * plot.height;
  };
  const ticks = Array.from(
    { length: 5 },
    (_, i) => (low + ((high - low) * i) / 4) * magnitude,
  ).filter(Number.isFinite);
  return {
    position,
    ticks: ticks.map((value) => ({ value, position: position(value) })),
    min: low * magnitude,
    max: high * magnitude,
  };
}

function pushLabel(
  scene: ChartScene,
  model: NativeChartModel,
  series: number,
  point: number,
  value: number,
  x: number,
  y: number,
  position: ChartLabelPosition,
  inside = position === "ctr",
): void {
  if (!model.dataLabels?.showValue || !finite(value)) return;
  scene.dataLabels.push({
    series,
    point,
    value,
    x,
    y,
    position,
    ...(inside ? { inside: true } : {}),
  });
}

/** Radar: categories on spokes, one closed polygon per series. */
function radar(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
  if (count < 3) return unsupported("radar-needs-three-categories");
  const values: number[] = [0];
  for (const series of model.series) {
    for (const point of series.values.points) {
      if (finite(point.value)) values.push(point.value);
    }
  }
  const unit = { x: 0, y: 0, width: 1, height: 1 };
  const scale = linearScale(values, true, unit, true, model.valueAxisScale);
  if (!scale) return unsupported("invalid-radar-scale");
  const center = {
    x: scene.plot.x + scene.plot.width / 2,
    y: scene.plot.y + scene.plot.height / 2,
  };
  // Leave a margin outside the outer ring for the category labels.
  const radius = (Math.min(scene.plot.width, scene.plot.height) / 2) * 0.72;
  const angle = (index: number): number => -Math.PI / 2 + (TAU * index) / count;
  const at = (value: number, index: number): ChartXY => {
    const f = Math.max(0, Math.min(1, scale.position(value)));
    return {
      x: center.x + Math.cos(angle(index)) * radius * f,
      y: center.y + Math.sin(angle(index)) * radius * f,
    };
  };
  const labels = categoryLabels(model.series[0]?.categories);
  const spokes = Array.from({ length: count }, (_, index) => ({
    index,
    angle: angle(index),
    end: {
      x: center.x + Math.cos(angle(index)) * radius,
      y: center.y + Math.sin(angle(index)) * radius,
    },
    text: labels.get(index) ?? String(index + 1),
  }));
  const rings = scale.ticks
    .filter((tick) => tick.position > 0)
    .map((tick) => ({
      value: tick.value,
      points: Array.from({ length: count }, (_, index) =>
        at(tick.value, index),
      ),
    }));
  scene.radar = { center, spokes, rings };
  scene.ticks = scale.ticks.map((tick) => ({
    value: tick.value,
    position: center.y - radius * tick.position,
  }));
  const filled = model.radarStyle === "filled";
  for (const series of model.series) {
    const data = indexed(series.values);
    const points: ChartXY[] = [];
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) {
        points.length = 0;
        break;
      }
      points.push(at(value, index));
    }
    if (points.length < 3) continue;
    if (filled) {
      scene.primitives.push({ kind: "polygon", points, series: series.index });
    }
    for (const [index, from] of points.entries()) {
      scene.primitives.push({
        kind: "line",
        from,
        to: points[(index + 1) % points.length]!,
        series: series.index,
      });
      if (model.radarStyle === "marker") {
        scene.primitives.push({
          kind: "marker",
          center: from,
          radius: 3,
          series: series.index,
          point: index,
        });
      }
      const raw = data.get(index);
      if (finite(raw)) {
        pushLabel(
          scene,
          model,
          series.index,
          index,
          raw,
          from.x,
          from.y,
          model.dataLabels?.position ?? "t",
        );
      }
    }
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((series) => ({
      series: series.index,
      text: series.name ?? String(series.index + 1),
    }));
  }
  return { kind: "scene", scene };
}

/**
 * Stock price-component roles. Named series ("Open", "High", "Low", "Close")
 * win over the positional fallback (HLC: High, Low, Close; OHLC: Open, High,
 * Low, Close).
 */
function stockRoles(series: ChartSeriesModel[]):
  | {
      high: ChartSeriesModel;
      low: ChartSeriesModel;
      close: ChartSeriesModel;
      open?: ChartSeriesModel;
    }
  | undefined {
  if (series.length !== 3 && series.length !== 4) return undefined;
  const byRole = new Map<string, ChartSeriesModel>();
  for (const item of series) {
    const role = item.name
      ?.trim()
      .toLowerCase()
      .match(/\b(open|high|low|close)\b/)?.[1];
    if (role && !byRole.has(role)) byRole.set(role, item);
  }
  const namesComplete =
    byRole.has("high") &&
    byRole.has("low") &&
    byRole.has("close") &&
    (series.length === 3 || byRole.has("open"));
  if (namesComplete) {
    return {
      open: byRole.get("open"),
      high: byRole.get("high")!,
      low: byRole.get("low")!,
      close: byRole.get("close")!,
    };
  }
  if (series.length === 3) {
    return { high: series[0]!, low: series[1]!, close: series[2]! };
  }
  return {
    open: series[0]!,
    high: series[1]!,
    low: series[2]!,
    close: series[3]!,
  };
}

/** Stock: high-low wicks, close ticks or open-close candlestick bodies. */
function stock(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
  const roles = stockRoles(model.series);
  if (!roles) return unsupported("stock-needs-three-or-four-series");
  const dataFor = (series: ChartSeriesModel): Map<number, number | null> =>
    indexed(series.values);
  const high = dataFor(roles.high);
  const low = dataFor(roles.low);
  const close = dataFor(roles.close);
  const open = roles.open ? dataFor(roles.open) : undefined;
  const values: number[] = [];
  for (const data of [high, low, close, open]) {
    if (!data) continue;
    for (const value of data.values()) if (finite(value)) values.push(value);
  }
  if (!values.length) return unsupported("empty-stock-data");
  const scale = linearScale(
    values,
    false,
    scene.plot,
    false,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-stock-scale");
  scene.ticks = scale.ticks;
  const slot = scene.plot.width / count;
  const centers = Array.from(
    { length: count },
    (_, index) => scene.plot.x + (index + 0.5) * slot,
  );
  const labels = categoryLabels(
    model.series.find((series) => series.categories)?.categories,
  );
  for (let index = 0; index < count; index += 1) {
    scene.categories.push({
      index,
      text: labels.get(index) ?? String(index + 1),
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((series) => ({
      series: series.index,
      text: series.name ?? String(series.index + 1),
    }));
  }
  const config = model.stock ?? {
    kind: model.series.length === 4 ? ("ohlc" as const) : ("hlc" as const),
    hiLowLines: true,
    upDownBars: model.series.length === 4,
  };
  const bodyWidth = slot * 0.6;
  const tickWidth = Math.min(6, slot * 0.2);
  for (let index = 0; index < count; index += 1) {
    const h = high.get(index);
    const l = low.get(index);
    const c = close.get(index);
    if (!finite(h) || !finite(l) || !finite(c)) continue;
    const x = centers[index]!;
    if (config.hiLowLines) {
      scene.primitives.push({
        kind: "line",
        from: { x, y: scale.position(h) },
        to: { x, y: scale.position(l) },
        series: roles.high.index,
      });
    }
    const closeY = scale.position(c);
    if (config.kind === "hlc") {
      scene.primitives.push({
        kind: "line",
        from: { x: x - tickWidth, y: closeY },
        to: { x: x + tickWidth, y: closeY },
        series: roles.close.index,
      });
    } else if (config.upDownBars && open) {
      const o = open.get(index);
      if (!finite(o)) continue;
      const openY = scale.position(o);
      const top = Math.min(openY, closeY);
      const height = Math.max(1, Math.abs(openY - closeY));
      scene.primitives.push({
        kind: "rect",
        box: { x: x - bodyWidth / 2, y: top, width: bodyWidth, height },
        series: roles.close.index,
        point: index,
      });
    }
    pushLabel(
      scene,
      model,
      roles.close.index,
      index,
      c,
      x,
      closeY,
      model.dataLabels?.position ?? "t",
    );
  }
  return { kind: "scene", scene };
}

function radial(model: NativeChartModel, scene: ChartScene): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("multiple-radial-series");
  }
  const series = model.series[0]!;
  const categories = indexed(series.categories);
  const values = series.values.points.filter((point) => finite(point.value));
  if (values.some((point) => point.value! < 0)) {
    return unsupported("negative-radial-values");
  }
  let max = 0;
  for (const point of values) max = Math.max(max, point.value!);
  if (max === 0) return unsupported("empty-radial-data");
  const positive = values.filter((point) => point.value! > 0);
  const total = positive.reduce((sum, point) => sum + point.value! / max, 0);
  const center = {
    x: scene.plot.x + scene.plot.width / 2,
    y: scene.plot.y + scene.plot.height / 2,
  };
  const radius = Math.min(scene.plot.width, scene.plot.height) / 2;
  const hole = (model.holeSize ?? 50) / 100;
  const startAngle =
    -Math.PI / 2 + ((model.firstSliceAngle ?? 0) * Math.PI) / 180;
  let angle = startAngle;
  for (const [i, point] of positive.entries()) {
    const endAngle =
      i === positive.length - 1
        ? startAngle + TAU
        : angle + (TAU * (point.value! / max)) / total;
    const innerRadius = model.kind === "doughnutChart" ? radius * hole : 0;
    scene.primitives.push({
      kind: "sector",
      center,
      radius,
      innerRadius,
      startAngle: angle,
      endAngle,
      series: series.index,
      point: point.index,
    });
    if (model.dataLabels?.showValue) {
      const mid = (angle + endAngle) / 2;
      const labelRadius =
        innerRadius > 0 ? (innerRadius + radius) / 2 : radius * 0.65;
      pushLabel(
        scene,
        model,
        series.index,
        point.index,
        point.value!,
        center.x + Math.cos(mid) * labelRadius,
        center.y + Math.sin(mid) * labelRadius,
        model.dataLabels.position ?? "ctr",
        (model.dataLabels.position ?? "ctr") === "ctr",
      );
    }
    angle = endAngle;
  }
  if (model.legendPosition) {
    scene.legend = values.map((point) => ({
      series: series.index,
      point: point.index,
      text: categories.get(point.index) ?? String(point.index + 1),
    }));
  }
  return { kind: "scene", scene };
}

/** Funnel (chartEx, import-only): centered bars in data-row order. */
function funnel(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("funnel-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  const items: Array<{ index: number; value: number }> = [];
  for (let index = 0; index < count; index += 1) {
    const value = data.get(index);
    if (!finite(value)) continue;
    if (value < 0) return unsupported("funnel-negative-value");
    items.push({ index, value });
  }
  if (!items.length) return unsupported("empty-funnel-data");
  const max = Math.max(...items.map((item) => item.value));
  if (!(max > 0)) return unsupported("empty-funnel-data");
  const categories = categoryLabels(series.categories);
  const centers = categoryCenters(
    model,
    count,
    scene.plot.y,
    scene.plot.height,
  );
  for (let index = 0; index < count; index += 1) {
    scene.categories.push({
      index,
      text: categories.get(index) ?? String(index + 1),
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((item) => ({
      series: item.index,
      text: item.name ?? String(item.index + 1),
    }));
  }
  const slot = scene.plot.height / count;
  const barHeight = slot * 0.86;
  const centerX = scene.plot.x + scene.plot.width / 2;
  for (const item of items) {
    const width = (item.value / max) * scene.plot.width;
    const centerY = centers[item.index]!;
    const box = {
      x: centerX - width / 2,
      y: centerY - barHeight / 2,
      width,
      height: barHeight,
    };
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: item.index,
      box,
    });
    if (model.dataLabels?.showValue) {
      const position = model.dataLabels.position ?? "ctr";
      let x = centerX;
      let y = centerY;
      if (position === "t") y = box.y;
      else if (position === "b") y = box.y + box.height;
      else if (position === "l") x = box.x;
      else if (position === "r") x = box.x + box.width;
      pushLabel(
        scene,
        model,
        series.index,
        item.index,
        item.value,
        x,
        y,
        position,
        position === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}

const MAX_HISTOGRAM_BINS = 1_000;
const FALLBACK_BIN_WIDTH = 5;

interface HistogramColumn {
  label: string;
  value: number;
}

function cleanHistogramNumber(value: number): number {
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

function histogramColumns(
  values: readonly (number | null)[],
  binning: NativeChartModel["histogram"],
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
function histogram(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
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
  for (const [index, column] of columns.entries()) {
    scene.categories.push({
      index,
      text: column.label,
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((item) => ({
      series: item.index,
      text: item.name ?? String(item.index + 1),
    }));
  }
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
      let x = box.x + box.width / 2;
      let y = box.y + box.height / 2;
      if (position === "t") y = box.y;
      else if (position === "b") y = box.y + box.height;
      else if (position === "l") x = box.x;
      else if (position === "r") x = box.x + box.width;
      pushLabel(
        scene,
        model,
        series.index,
        index,
        column.value,
        x,
        y,
        position,
        requested === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}

/** Pareto columns: largest first, equal columns keep their source order. */
function orderParetoColumns(
  columns: readonly HistogramColumn[],
): HistogramColumn[] {
  return columns
    .map((column, index) => ({ column, index }))
    .sort((a, b) => b.column.value - a.column.value || a.index - b.index)
    .map((entry) => entry.column);
}

/** Pareto (chartEx, import-only): sorted columns + cumulative-share line. */
function pareto(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("pareto-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  let columns: HistogramColumn[];
  if (model.pareto?.source === "bins") {
    const raw: (number | null)[] = [];
    for (let index = 0; index < count; index += 1) {
      raw.push(data.get(index) ?? null);
    }
    const built = histogramColumns(
      raw,
      model.histogram,
      series.values.formatCode,
    );
    if (built.kind !== "ok") return unsupported(built.reason);
    columns = orderParetoColumns(built.columns);
  } else {
    const categories = categoryLabels(series.categories);
    const sums = new Map<string, number>();
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) continue;
      const label = categories.get(index) ?? "";
      sums.set(label, (sums.get(label) ?? 0) + value);
    }
    const aggregated: HistogramColumn[] = [];
    for (const [label, value] of sums) {
      if (!(value >= 0)) continue;
      aggregated.push({ label, value: cleanHistogramNumber(value) });
    }
    columns = orderParetoColumns(aggregated);
  }
  if (!columns.length) return unsupported("empty-pareto-data");
  let total = 0;
  for (const column of columns) total += column.value;
  if (!(total > 0)) return unsupported("empty-pareto-data");
  const primary = linearScale(
    columns.map((column) => column.value),
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!primary) return unsupported("invalid-pareto-scale");
  const cumulative = linearScale(
    [0, 1],
    false,
    scene.plot,
    true,
    model.secondaryAxis?.scale,
  );
  if (!cumulative) return unsupported("invalid-pareto-percent-scale");
  scene.ticks = primary.ticks;
  if (model.secondaryAxis?.visible !== false) {
    scene.secondaryTicks = cumulative.ticks;
  }
  const plot = scene.plot;
  const clampY = (y: number): number =>
    Math.min(plot.y + plot.height, Math.max(plot.y, y));
  const slot = plot.width / columns.length;
  const centers = columns.map((_, index) => plot.x + (index + 0.5) * slot);
  for (const [index, column] of columns.entries()) {
    scene.categories.push({
      index,
      text: column.label,
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((item) => ({
      series: item.index,
      text: item.name ?? String(item.index + 1),
    }));
  }
  const rawGap = model.pareto?.gapWidth ?? 1 / 3;
  const gap = Math.min(5, Math.max(0, rawGap));
  const barWidth = slot / (1 + gap);
  const baseline = clampY(primary.position(0));
  const points: ChartXY[] = [];
  let running = 0;
  for (const [index, column] of columns.entries()) {
    const top = clampY(primary.position(column.value));
    const box = {
      x: centers[index]! - barWidth / 2,
      y: Math.min(top, baseline),
      width: barWidth,
      height: Math.abs(baseline - top),
    };
    if (box.height > 1e-6) {
      scene.primitives.push({
        kind: "rect",
        series: series.index,
        point: index,
        box,
      });
    }
    if (model.dataLabels?.showValue) {
      const requested = model.dataLabels.position;
      const position = requested ?? "t";
      let x = centers[index]!;
      let y = box.y + box.height / 2;
      if (position === "t") y = box.y;
      else if (position === "b") y = box.y + box.height;
      else if (position === "l") x = box.x;
      else if (position === "r") x = box.x + box.width;
      pushLabel(
        scene,
        model,
        series.index,
        index,
        column.value,
        x,
        y,
        position,
        requested === "ctr",
      );
    }
    running += column.value;
    points.push({
      x: centers[index]!,
      y: clampY(cumulative.position(running / total)),
    });
  }
  const lineSeries = series.index + 1;
  for (let index = 1; index < points.length; index += 1) {
    scene.primitives.push({
      kind: "line",
      from: points[index - 1]!,
      to: points[index]!,
      series: lineSeries,
    });
  }
  return { kind: "scene", scene };
}

const BOX_WHISKER_PX_PER_PT = 96 / 72;
const BOX_WHISKER_AUTO_GAP = 1 / 3;
const BOX_WHISKER_MAX_GAP = 5;
const BOX_WHISKER_CLUSTER_FILL = 0.98;
const BOX_WHISKER_SERIES_SPACING = 0.1;
const BOX_WHISKER_CAP_SHARE = 0.3;
const BOX_WHISKER_REACH = 1.5;
const BOX_WHISKER_MEAN_MARK = 6 * BOX_WHISKER_PX_PER_PT;
const BOX_WHISKER_POINT_SIZE = 3.12 * BOX_WHISKER_PX_PER_PT;
const BOX_WHISKER_LABEL_GAP = 0.08 * BOX_WHISKER_PX_PER_PT;
const BOX_WHISKER_BOTTOM_REACH = 1.1 * BOX_WHISKER_PX_PER_PT;
const BOX_WHISKER_LINE_SHADE = 0.8;

type BoxWhiskerQuartileMethod = "exclusive" | "inclusive";
type BoxWhiskerSettings = NonNullable<ChartSeriesModel["boxWhisker"]>;

interface BoxWhiskerStatistics {
  count: number;
  firstQuartile: number;
  median: number;
  thirdQuartile: number;
  mean: number;
  whiskerLow: number;
  whiskerHigh: number;
  outliers: number[];
  inner: number[];
}

/** Quantile of ascending values at (n + 1)q (exclusive) or (n - 1)q + 1 (inclusive). */
export function quartileOf(
  sorted: ArrayLike<number>,
  fraction: number,
  method: BoxWhiskerQuartileMethod,
): number {
  const count = sorted.length;
  if (count === 0) return Number.NaN;
  const raw =
    method === "inclusive"
      ? (count - 1) * fraction + 1
      : (count + 1) * fraction;
  const position = Math.min(count, Math.max(1, raw));
  const below = Math.floor(position);
  const low = sorted[below - 1]!;
  if (below >= count) return low;
  return low + (position - below) * (sorted[below]! - low);
}

/** Box statistics of one group; non-finite values are skipped. */
export function boxWhiskerStatistics(
  values: readonly number[],
  method: BoxWhiskerQuartileMethod,
): BoxWhiskerStatistics | null {
  let count = 0;
  let sum = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    count += 1;
    sum += value;
  }
  if (count === 0) return null;
  const sorted = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  const firstQuartile = quartileOf(sorted, 0.25, method);
  const thirdQuartile = quartileOf(sorted, 0.75, method);
  const reach = BOX_WHISKER_REACH * (thirdQuartile - firstQuartile);
  const lowFence = firstQuartile - reach;
  const highFence = thirdQuartile + reach;
  let whiskerLow = Number.POSITIVE_INFINITY;
  let whiskerHigh = Number.NEGATIVE_INFINITY;
  const outliers: number[] = [];
  for (const value of sorted) {
    if (value < lowFence || value > highFence) {
      outliers.push(value);
      continue;
    }
    whiskerLow = Math.min(whiskerLow, value);
    whiskerHigh = Math.max(whiskerHigh, value);
  }
  const inner: number[] = [];
  for (const value of sorted) {
    if (value > whiskerLow && value < whiskerHigh) inner.push(value);
  }
  const mean = sum / count;
  return {
    count,
    firstQuartile,
    median: quartileOf(sorted, 0.5, method),
    thirdQuartile,
    mean: Number.isFinite(mean) ? mean : firstQuartile,
    whiskerLow,
    whiskerHigh,
    outliers,
    inner,
  };
}

export function boxWhiskerGroups(series: readonly ChartSeriesModel[]): {
  categories: string[];
  values: number[][][];
} {
  const slots = new Map<string, number>();
  const categories: string[] = [];
  const grouped: number[][][] = [];
  for (const item of series) {
    const groups: number[][] = [];
    const categoryByIndex = new Map<number, string | null>();
    for (const point of item.categories?.points ?? []) {
      categoryByIndex.set(point.index, point.value);
    }
    for (const point of item.values.points) {
      if (!finite(point.value)) continue;
      const name = categoryByIndex.get(point.index) ?? "";
      let slot = slots.get(name);
      if (slot === undefined) {
        slot = categories.length;
        slots.set(name, slot);
        categories.push(name);
      }
      (groups[slot] ??= []).push(point.value);
    }
    grouped.push(groups);
  }
  return { categories, values: grouped };
}

function boxWhiskerSettings(series: ChartSeriesModel): BoxWhiskerSettings {
  return (
    series.boxWhisker ?? {
      quartileMethod: "exclusive",
      meanLine: false,
      meanMarker: true,
      nonoutliers: false,
      outliers: true,
    }
  );
}

/** Paint metadata for a box-and-whisker series outline and fill. */
export function boxWhiskerSeriesStyle(
  series: ChartSeriesModel,
): ChartPrimitiveStyle {
  return {
    ...(series.seriesFillNone
      ? { fillColor: null }
      : series.seriesColor
        ? { fillColor: series.seriesColor }
        : {}),
    ...(series.seriesLineNone
      ? { strokeColor: null }
      : series.seriesLineColor
        ? { strokeColor: series.seriesLineColor }
        : { strokeShade: BOX_WHISKER_LINE_SHADE }),
    strokeWidth: (series.seriesLineWidthPt ?? 0.75) * BOX_WHISKER_PX_PER_PT,
  };
}

/** Box and whisker (chartEx, import-only): grouped raw values per category. */
function boxWhisker(
  model: NativeChartModel,
  scene: ChartScene,
): ChartLayoutResult {
  const groups = boxWhiskerGroups(model.series);
  if (groups.categories.length === 0) {
    return unsupported("empty-box-whisker-data");
  }
  const drawn = model.series.map((series, index) => {
    const settings = boxWhiskerSettings(series);
    const lists = groups.values[index] ?? [];
    return {
      series,
      settings,
      boxes: groups.categories.map((_, slot) => {
        const list = lists[slot];
        return list
          ? boxWhiskerStatistics(list, settings.quartileMethod)
          : null;
      }),
    };
  });
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  const extend = (value: number): void => {
    low = Math.min(low, value);
    high = Math.max(high, value);
  };
  for (const { settings, boxes } of drawn) {
    for (const stats of boxes) {
      if (!stats) continue;
      extend(stats.whiskerLow);
      extend(stats.whiskerHigh);
      if (settings.meanLine || settings.meanMarker) extend(stats.mean);
      if (settings.outliers) {
        for (const value of stats.outliers) extend(value);
      }
    }
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return unsupported("invalid-box-whisker-scale");
  }
  const scale = linearScale(
    [low, high],
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-box-whisker-scale");
  scene.ticks = scale.ticks;

  const slot = scene.plot.width / groups.categories.length;
  const centers = groups.categories.map(
    (_, index) => scene.plot.x + (index + 0.5) * slot,
  );
  for (const [index, text] of groups.categories.entries()) {
    scene.categories.push({
      index,
      text,
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((series) => ({
      series: series.index,
      text: series.name ?? String(series.index + 1),
    }));
  }

  const rawGap = model.boxWhisker?.gapWidth ?? BOX_WHISKER_AUTO_GAP;
  const gap = Math.min(BOX_WHISKER_MAX_GAP, Math.max(0, rawGap));
  const room = slot / (1 + gap);
  const seriesCount = drawn.length;
  const width =
    seriesCount === 1
      ? room
      : (BOX_WHISKER_CLUSTER_FILL * room) /
        (seriesCount + BOX_WHISKER_SERIES_SPACING * (seriesCount - 1));
  const pitch = width * (1 + BOX_WHISKER_SERIES_SPACING);
  const domainMin = scale.min;
  const domainMax = scale.max;
  const clamp = (value: number): number =>
    Math.min(domainMax, Math.max(domainMin, value));
  const inside = (value: number): boolean =>
    value >= domainMin && value <= domainMax;
  const y = (value: number): number => scale.position(clamp(value));
  const plotBottom = y(domainMin);

  let firstFormatCode: string | undefined;
  for (const series of model.series) {
    if (series.values.formatCode) {
      firstFormatCode = series.values.formatCode;
      break;
    }
  }

  for (const [order, { series, settings, boxes }] of drawn.entries()) {
    const style = boxWhiskerSeriesStyle(series);
    const means: ChartXY[] = [];
    const dataLabels = series.dataLabels;
    const labelsEnabled =
      Boolean(dataLabels?.showValue) &&
      (dataLabels?.position === undefined || dataLabels.position === "r");
    const labelFormat = dataLabels?.formatCode ?? firstFormatCode ?? "General";
    for (const [slotIndex, stats] of boxes.entries()) {
      if (!stats) continue;
      const left = centers[slotIndex]! - room / 2 + order * pitch;
      const center = left + width / 2;
      const cap = (BOX_WHISKER_CAP_SHARE * width) / 2;
      const line = (from: ChartXY, to: ChartXY, role: string): void => {
        scene.primitives.push({
          kind: "line",
          from,
          to,
          series: series.index,
          point: slotIndex,
          ...style,
          role,
        });
      };
      for (const [end, edge] of [
        [stats.whiskerLow, stats.firstQuartile],
        [stats.whiskerHigh, stats.thirdQuartile],
      ] as const) {
        const endY = y(end);
        line(
          { x: center - cap, y: endY },
          { x: center + cap, y: endY },
          "whisker-cap",
        );
        if (end !== edge) {
          line(
            { x: center, y: endY },
            { x: center, y: y(edge) },
            "whisker-stem",
          );
        }
      }
      const top = y(stats.thirdQuartile);
      const bottom = y(stats.firstQuartile);
      scene.primitives.push({
        kind: "rect",
        series: series.index,
        point: slotIndex,
        box: { x: left, y: top, width, height: bottom - top },
        ...style,
        role: "box",
      });
      line(
        { x: left, y: y(stats.median) },
        { x: left + width, y: y(stats.median) },
        "median",
      );
      const points = [
        ...(settings.nonoutliers ? stats.inner : []),
        ...(settings.outliers ? stats.outliers : []),
      ];
      for (const value of points) {
        if (!inside(value)) continue;
        scene.primitives.push({
          kind: "marker",
          center: { x: center, y: y(value) },
          radius: BOX_WHISKER_POINT_SIZE / 2,
          series: series.index,
          point: slotIndex,
          shape: "diamond",
          ...style,
          role: "point",
        });
      }
      if (settings.meanMarker && inside(stats.mean)) {
        scene.primitives.push({
          kind: "marker",
          center: { x: center, y: y(stats.mean) },
          radius: BOX_WHISKER_MEAN_MARK / 2,
          series: series.index,
          point: slotIndex,
          shape: "x",
          ...style,
          fillColor: null,
          role: "mean",
        });
      }
      means.push({ x: center, y: y(stats.mean) });
      if (labelsEnabled && dataLabels) {
        const values = {
          box: [stats.firstQuartile, stats.median, stats.thirdQuartile].filter(
            inside,
          ),
          whiskers: [stats.whiskerLow, stats.whiskerHigh].filter(inside),
          points: points.filter(inside),
          mean: settings.meanMarker && inside(stats.mean) ? stats.mean : null,
        };
        const addLabel = (value: number, anchor: number): void => {
          if (!finite(value)) return;
          scene.dataLabels.push({
            series: series.index,
            point: slotIndex,
            value,
            x: anchor,
            y: y(value),
            position: "r",
            formatCode: labelFormat,
            gap: BOX_WHISKER_LABEL_GAP,
            maxBottom: plotBottom + BOX_WHISKER_BOTTOM_REACH,
            independent: true,
          });
        };
        for (const value of values.whiskers) addLabel(value, center + cap);
        for (const value of values.box) addLabel(value, left + width);
        for (const value of values.points) {
          addLabel(value, center + BOX_WHISKER_POINT_SIZE / 2);
        }
        if (values.mean !== null) {
          addLabel(values.mean, center + BOX_WHISKER_MEAN_MARK / 2);
        }
      }
    }
    if (settings.meanLine && means.length > 1) {
      for (let index = 1; index < means.length; index += 1) {
        scene.primitives.push({
          kind: "line",
          from: means[index - 1]!,
          to: means[index]!,
          series: series.index,
          point: index - 1,
          ...style,
          role: "mean-line",
        });
      }
    }
  }
  return { kind: "scene", scene };
}

/** Waterfall: subtotal bars reset at zero, deltas accumulate from running total. */
function waterfall(
  model: NativeChartModel,
  scene: ChartScene,
  count: number,
): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("waterfall-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  const subtotals = new Set(model.waterfall?.subtotals ?? []);
  if (
    [...subtotals].some(
      (index) => !Number.isInteger(index) || index < 0 || index >= count,
    )
  ) {
    return unsupported("invalid-waterfall-subtotal");
  }
  const bars: Array<{
    index: number;
    value: number;
    start: number;
    end: number;
  }> = [];
  const extentValues: number[] = [];
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    const value = data.get(index);
    if (!finite(value)) continue;
    const subtotal = subtotals.has(index);
    const start = subtotal ? 0 : running;
    const end = subtotal ? value : running + value;
    running = end;
    bars.push({ index, value, start, end });
    extentValues.push(start, end);
  }
  if (!bars.length) return unsupported("empty-waterfall-data");
  const scale = linearScale(
    extentValues,
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-waterfall-scale");
  scene.ticks = scale.ticks;
  const categories = categoryLabels(series.categories);
  const centers = categoryCenters(model, count, scene.plot.x, scene.plot.width);
  for (let index = 0; index < count; index += 1) {
    scene.categories.push({
      index,
      text: categories.get(index) ?? String(index + 1),
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((item) => ({
      series: item.index,
      text: item.name ?? String(item.index + 1),
    }));
  }
  const slot = scene.plot.width / count;
  const barWidth = slot * 0.8;
  for (const bar of bars) {
    const centerX = scene.plot.x + (bar.index + 0.5) * slot;
    const startY = scale.position(bar.start);
    const endY = scale.position(bar.end);
    const box = {
      x: centerX - barWidth / 2,
      y: Math.min(startY, endY),
      width: barWidth,
      height: Math.abs(endY - startY),
    };
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: bar.index,
      box,
    });
    if (model.dataLabels?.showValue) {
      const requested = model.dataLabels.position;
      const position = requested ?? (bar.end < bar.start ? "b" : "t");
      let x = box.x + box.width / 2;
      let y = box.y + box.height / 2;
      if (position === "t") y = box.y;
      else if (position === "b") y = box.y + box.height;
      else if (position === "l") x = box.x;
      else if (position === "r") x = box.x + box.width;
      pushLabel(
        scene,
        model,
        series.index,
        bar.index,
        bar.value,
        x,
        y,
        position,
        requested === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}

/**
 * Local CSS-pixel geometry only. No DOM, Canvas, PDF or font dependency.
 * Auto axes, gap behavior, theme colours and hole size defaults are provisional,
 * not Word fidelity claims. The original chart remains source-backed.
 */
export function layoutNativeChart(
  model: NativeChartModel,
  width: number,
  height: number,
  plotOverride?: ChartBox,
): ChartLayoutResult {
  if (
    !finite(width) ||
    !finite(height) ||
    width < 120 ||
    height < 100 ||
    width > 4096 ||
    height > 4096
  ) {
    return unsupported("invalid-chart-bounds");
  }
  if (model.series.length === 0 || model.series.length > 128) {
    return unsupported("invalid-series-count");
  }
  const isRadar = model.kind === "radarChart";
  const isRadial =
    model.kind === "pieChart" || model.kind === "doughnutChart" || isRadar;
  const isBar = model.kind === "barChart";
  const isLine = model.kind === "lineChart";
  const isArea = model.kind === "areaChart";
  const isBubble = model.kind === "bubbleChart";
  const isStock = model.kind === "stockChart";
  const isWaterfall = model.kind === "waterfallChart";
  const isFunnel = model.kind === "funnelChart";
  const isHistogram = model.kind === "histogramChart";
  const isPareto = model.kind === "paretoChart";
  const isBoxWhisker = model.kind === "boxWhiskerChart";
  const isScatter = model.kind === "scatterChart" || isBubble;
  if (
    !isRadial &&
    !isBar &&
    !isLine &&
    !isArea &&
    !isScatter &&
    !isStock &&
    !isWaterfall &&
    !isFunnel &&
    !isHistogram &&
    !isPareto &&
    !isBoxWhisker
  ) {
    return unsupported("layout-family-not-supported");
  }
  if (
    (isWaterfall || isFunnel || isHistogram || isPareto || isBoxWhisker) &&
    model.grouping !== undefined
  ) {
    return unsupported("layout-grouping-not-supported");
  }
  const allowsStacking = isBar || isLine || isArea;
  const groupingAllowed =
    model.grouping === undefined ||
    model.grouping === "clustered" ||
    model.grouping === "standard" ||
    (allowsStacking &&
      (model.grouping === "stacked" || model.grouping === "percentStacked"));
  if (!groupingAllowed) {
    return unsupported("layout-grouping-not-supported");
  }
  const count = Math.max(
    ...model.series.map((series) =>
      Math.max(
        extent(series.values),
        extent(series.categories),
        isScatter ? extent(series.xValues) : 0,
      ),
    ),
  );
  if (isHistogram && count === 0) {
    return unsupported("empty-histogram-data");
  }
  if (isPareto && count === 0) {
    return unsupported("empty-pareto-data");
  }
  if (isBoxWhisker && count === 0) {
    return unsupported("empty-box-whisker-data");
  }
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count >
      (isHistogram || isPareto || isBoxWhisker
        ? NATIVE_CHART_MAX_POINTS
        : MAX_CATEGORIES) ||
    (!isHistogram && !isPareto && !isBoxWhisker
      ? count * model.series.length > MAX_POINTS
      : isBoxWhisker && count * model.series.length > NATIVE_CHART_MAX_POINTS)
  ) {
    return unsupported("layout-point-limit");
  }

  const horizontal = (isBar && model.direction === "bar") || isFunnel;
  const top = model.title ? 32 : 12;
  const left = isRadial ? 12 : 48;
  const bottom = isRadial ? 12 : 28;
  const plot = plotOverride ?? {
    x: left,
    y: top,
    width: width - left - 12,
    height: height - top - bottom,
  };
  if (
    ![plot.x, plot.y, plot.width, plot.height].every(Number.isFinite) ||
    plot.x < 0 ||
    plot.y < 0 ||
    plot.width < 24 ||
    plot.height < 24 ||
    plot.x + plot.width > width ||
    plot.y + plot.height > height
  ) {
    return unsupported("invalid-plot-bounds");
  }
  const scene: ChartScene = {
    bounds: { x: 0, y: 0, width, height },
    plot,
    ...(model.title ? { title: model.title } : {}),
    orientation: isRadial ? "radial" : horizontal ? "horizontal" : "vertical",
    ticks: [],
    categories: [],
    legend: [],
    primitives: [],
    dataLabels: [],
  };
  if (isRadar) return radar(model, scene, count);
  if (isRadial) return radial(model, scene);
  if (isStock) return stock(model, scene, count);
  if (isBoxWhisker) return boxWhisker(model, scene);
  if (isPareto) return pareto(model, scene, count);
  if (isHistogram) return histogram(model, scene, count);
  if (isWaterfall) return waterfall(model, scene, count);
  if (isFunnel) return funnel(model, scene, count);

  if (isScatter) {
    const xValues: number[] = [];
    const yValues: number[] = [];
    for (const series of model.series) {
      const xs = series.xValues ? indexed(series.xValues) : undefined;
      const ys = indexed(series.values);
      for (let index = 0; index < count; index += 1) {
        const x = xs ? xs.get(index) : index + 1;
        const y = ys.get(index);
        if (finite(x) && finite(y)) {
          xValues.push(x);
          yValues.push(y);
        }
      }
    }
    if (!xValues.length) return unsupported("empty-scatter-data");
    const xScale = linearScale(xValues, true, plot, false);
    const yScale = linearScale(
      yValues,
      false,
      plot,
      false,
      model.valueAxisScale,
    );
    if (!xScale || !yScale) return unsupported("invalid-scatter-scale");
    scene.ticks = yScale.ticks;
    scene.xTicks = xScale.ticks;
    if (model.legendPosition) {
      scene.legend = model.series.map((series) => ({
        series: series.index,
        text: series.name ?? String(series.index + 1),
      }));
    }
    const style = isBubble ? "marker" : (model.scatterStyle ?? "lineMarker");
    const drawLine = style !== "marker";
    const drawMarker = style !== "line" && style !== "smooth";
    // Bubble area is proportional to its size; the largest bubble gets a
    // provisional radius of a ninth of the plot's short side.
    let maxSize = 0;
    if (isBubble) {
      for (const series of model.series) {
        for (const point of series.bubbleSizes?.points ?? []) {
          if (finite(point.value) && point.value > maxSize)
            maxSize = point.value;
        }
      }
      if (!(maxSize > 0)) return unsupported("empty-bubble-sizes");
    }
    const maxRadius = Math.min(plot.width, plot.height) / 9;
    for (const series of model.series) {
      const xs = series.xValues ? indexed(series.xValues) : undefined;
      const ys = indexed(series.values);
      const sizes = isBubble ? indexed(series.bubbleSizes) : undefined;
      let previous: ChartXY | undefined;
      for (let index = 0; index < count; index += 1) {
        const x = xs ? xs.get(index) : index + 1;
        const y = ys.get(index);
        if (!finite(x) || !finite(y)) {
          previous = undefined;
          continue;
        }
        const current = { x: xScale.position(x), y: yScale.position(y) };
        if (drawLine && previous) {
          scene.primitives.push({
            kind: "line",
            from: previous,
            to: current,
            series: series.index,
          });
        }
        let radius = 3;
        if (sizes) {
          const size = sizes.get(index);
          if (!finite(size) || size <= 0) {
            previous = undefined;
            continue;
          }
          radius = maxRadius * Math.sqrt(size / maxSize);
        }
        if (drawMarker) {
          scene.primitives.push({
            kind: "marker",
            center: current,
            radius,
            series: series.index,
            point: index,
          });
        }
        pushLabel(
          scene,
          model,
          series.index,
          index,
          y,
          current.x,
          current.y,
          model.dataLabels?.position ?? "t",
        );
        previous = current;
      }
    }
    return { kind: "scene", scene };
  }

  const stacked =
    model.grouping === "stacked" || model.grouping === "percentStacked";
  const percent = model.grouping === "percentStacked";
  const rawValues = model.series.map((series) => indexed(series.values));
  const shareTotals = new Map<number, number>();
  if (percent) {
    for (let index = 0; index < count; index += 1) {
      let total = 0;
      for (const [seriesPosition, data] of rawValues.entries()) {
        if (model.series[seriesPosition]!.plotAs === "line") continue;
        const value = data.get(index);
        if (finite(value)) total += Math.abs(value);
      }
      shareTotals.set(index, total);
    }
  }
  const plottedValues = model.series.map((series, seriesPosition) => {
    const raw = rawValues[seriesPosition]!;
    if (!percent || series.plotAs === "line") return raw;
    return new Map(
      Array.from(raw.entries()).map(([index, value]) => {
        if (!finite(value)) return [index, null] as const;
        const total = shareTotals.get(index) ?? 0;
        return [index, total > 0 ? value / total : 0] as const;
      }),
    );
  });

  const all: number[] = [];
  const secondaryValues: number[] = [];
  for (const [seriesPosition, data] of plottedValues.entries()) {
    const series = model.series[seriesPosition]!;
    // In a percent-stacked combo, a primary-axis line keeps raw values and
    // may extend past the 0..1 plot domain (clipped by the painter), just as
    // bar shares do not grow the axis around it.
    if (percent && series.plotAs === "line" && !series.secondary) continue;
    const target = series.secondary ? secondaryValues : all;
    for (const value of data.values()) if (finite(value)) target.push(value);
  }
  if (!all.length) return unsupported("empty-cartesian-data");
  if (percent) {
    // Percent shares always live within at least [-1, 1]; keep zero baseline.
    all.push(0, 1);
  }
  const scale = linearScale(all, horizontal, plot, true, model.valueAxisScale);
  if (!scale) return unsupported("invalid-cartesian-scale");
  scene.ticks = scale.ticks;
  const primaryPosition = scale.position;
  let secondaryPosition = primaryPosition;
  if (secondaryValues.length) {
    const secondary = linearScale(
      secondaryValues,
      horizontal,
      plot,
      true,
      model.secondaryAxis?.scale,
    );
    if (!secondary) return unsupported("invalid-secondary-scale");
    scene.secondaryTicks = secondary.ticks;
    secondaryPosition = secondary.position;
  }
  const positionOf = (series: { secondary?: true }) =>
    series.secondary ? secondaryPosition : primaryPosition;
  const position = primaryPosition;

  const slot = (horizontal ? plot.height : plot.width) / count;
  const categoryMaps = model.series.map((series) =>
    categoryLabels(series.categories),
  );
  const centers = categoryCenters(
    model,
    count,
    horizontal ? plot.y : plot.x,
    horizontal ? plot.height : plot.width,
  );
  for (let index = 0; index < count; index += 1) {
    const text = categoryMaps
      .map((categories) => categories.get(index))
      .find((item) => item != null);
    scene.categories.push({
      index,
      text: text ?? String(index + 1),
      position: centers[index]!,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((series) => ({
      series: series.index,
      text: series.name ?? String(series.index + 1),
    }));
  }

  // Combo charts draw plotAs="line" series over the columns; only the
  // column series share the slot, in their own order.
  const barOrdinal = new Map<number, number>();
  for (const [position, item] of model.series.entries()) {
    if (item.plotAs !== "line") barOrdinal.set(position, barOrdinal.size);
  }
  const barCount = Math.max(1, barOrdinal.size);
  const barWidth = stacked ? slot * 0.8 : (slot * 0.8) / barCount;
  const positiveStacks = new Map<number, number>();
  const negativeStacks = new Map<number, number>();
  const stackBase = model.series.map(() => new Map<number, number>());
  const stackEnd = model.series.map(() => new Map<number, number>());
  if (stacked) {
    for (const [seriesPosition, series] of model.series.entries()) {
      // Combo line series overlay the stack; they are not part of it.
      if (series.plotAs === "line") continue;
      const data = plottedValues[seriesPosition]!;
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) continue;
        const stacks = value >= 0 ? positiveStacks : negativeStacks;
        const base = stacks.get(index) ?? 0;
        const end = base + value;
        stacks.set(index, end);
        stackBase[seriesPosition]!.set(index, base);
        stackEnd[seriesPosition]!.set(index, end);
      }
    }
  }

  for (const [seriesPosition, series] of model.series.entries()) {
    const data = plottedValues[seriesPosition]!;
    const raw = rawValues[seriesPosition]!;
    const baseFor = (index: number): number =>
      stacked ? (stackBase[seriesPosition]!.get(index) ?? 0) : 0;
    const endFor = (index: number, value: number): number =>
      stacked
        ? (stackEnd[seriesPosition]!.get(index) ?? baseFor(index) + value)
        : value;
    if (isBar && series.plotAs !== "line") {
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) continue;
        const rawValue = raw.get(index);
        const center = (horizontal ? plot.y : plot.x) + (index + 0.5) * slot;
        const offset = stacked
          ? center - slot * 0.4
          : center -
            slot * 0.4 +
            (barOrdinal.get(seriesPosition) ?? 0) * barWidth;
        const base = baseFor(index);
        const end = endFor(index, value);
        const coordinateBase = position(base);
        const coordinateEnd = position(end);
        const box = horizontal
          ? {
              x: Math.min(coordinateBase, coordinateEnd),
              y: offset,
              width: Math.abs(coordinateEnd - coordinateBase),
              height: barWidth,
            }
          : {
              x: offset,
              y: Math.min(coordinateBase, coordinateEnd),
              width: barWidth,
              height: Math.abs(coordinateEnd - coordinateBase),
            };
        scene.primitives.push({
          kind: "rect",
          series: series.index,
          point: index,
          box,
        });
        if (model.dataLabels?.showValue && finite(rawValue)) {
          const requested = model.dataLabels.position ?? "ctr";
          const labelPosition: ChartLabelPosition =
            model.dataLabels.position ?? (horizontal ? "r" : "t");
          const centerX = box.x + box.width / 2;
          const centerY = box.y + box.height / 2;
          let x = centerX;
          let y = centerY;
          if (labelPosition === "t") y = horizontal ? centerY : box.y;
          else if (labelPosition === "b")
            y = horizontal ? centerY : box.y + box.height;
          else if (labelPosition === "l") x = box.x;
          else if (labelPosition === "r") x = box.x + box.width;
          pushLabel(
            scene,
            model,
            series.index,
            index,
            rawValue,
            x,
            y,
            labelPosition,
            requested === "ctr" && labelPosition === "ctr",
          );
        }
      }
      continue;
    }

    if (isLine || series.plotAs === "line") {
      let previous: ChartXY | undefined;
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) {
          previous = undefined;
          continue;
        }
        const end = endFor(index, value);
        const valuePosition = positionOf(series)(end);
        const current = horizontal
          ? { x: valuePosition, y: centers[index]! }
          : { x: centers[index]!, y: valuePosition };
        if (previous) {
          scene.primitives.push({
            kind: "line",
            from: previous,
            to: current,
            series: series.index,
          });
        }
        scene.primitives.push({
          kind: "marker",
          center: current,
          radius: Math.min(3, slot / 4),
          series: series.index,
          point: index,
        });
        const rawValue = raw.get(index);
        if (finite(rawValue)) {
          pushLabel(
            scene,
            model,
            series.index,
            index,
            rawValue,
            current.x,
            current.y,
            model.dataLabels?.position ?? (horizontal ? "r" : "t"),
          );
        }
        previous = current;
      }
      continue;
    }

    // Area chart: contiguous filled bands between the series baseline and its
    // top edge; null points split bands instead of bridging across gaps.
    const runs: Array<{
      top: ChartXY[];
      bottom: ChartXY[];
      points: Array<{ index: number; raw: number }>;
    }> = [];
    let run:
      | {
          top: ChartXY[];
          bottom: ChartXY[];
          points: Array<{ index: number; raw: number }>;
        }
      | undefined;
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) {
        if (run) runs.push(run);
        run = undefined;
        continue;
      }
      const end = endFor(index, value);
      const x = (horizontal ? plot.y : plot.x) + (index + 0.5) * slot;
      const top = { x, y: position(end) };
      const bottom = { x, y: position(baseFor(index)) };
      if (!run) run = { top: [], bottom: [], points: [] };
      run.top.push(top);
      run.bottom.push(bottom);
      const rawValue = raw.get(index);
      if (finite(rawValue)) run.points.push({ index, raw: rawValue });
    }
    if (run) runs.push(run);
    for (const band of runs) {
      if (band.top.length < 2) continue;
      scene.primitives.push({
        kind: "polygon",
        series: series.index,
        points: [...band.top, ...[...band.bottom].reverse()],
      });
      for (const point of band.points) {
        const topIndex = band.points.indexOf(point);
        const anchor = band.top[topIndex]!;
        pushLabel(
          scene,
          model,
          series.index,
          point.index,
          point.raw,
          anchor.x,
          anchor.y,
          model.dataLabels?.position ?? "t",
        );
      }
    }
  }
  if (!stacked && !horizontal && !percent) {
    for (const [seriesPosition, series] of model.series.entries()) {
      const bars = series.errorBars;
      if (bars && bars.value > 0 && Number.isFinite(bars.value)) {
        const data = rawValues[seriesPosition]!;
        const cap = Math.min(6, slot / 6);
        for (let index = 0; index < count; index += 1) {
          const value = data.get(index);
          if (!finite(value)) continue;
          const x =
            plot.x +
            (index + 0.5) * slot +
            (isBar && series.plotAs !== "line"
              ? ((barOrdinal.get(seriesPosition) ?? 0) - (barCount - 1) / 2) *
                barWidth
              : 0);
          const at = positionOf(series);
          const top = { x, y: at(value + bars.value) };
          const bottom = { x, y: at(value - bars.value) };
          scene.primitives.push(
            { kind: "line", from: top, to: bottom, series: series.index },
            {
              kind: "line",
              from: { x: x - cap, y: top.y },
              to: { x: x + cap, y: top.y },
              series: series.index,
            },
            {
              kind: "line",
              from: { x: x - cap, y: bottom.y },
              to: { x: x + cap, y: bottom.y },
              series: series.index,
            },
          );
        }
      }
      if (series.trendline?.kind !== "linear") continue;
      const data = rawValues[seriesPosition]!;
      const pts: { x: number; y: number }[] = [];
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (finite(value)) pts.push({ x: index, y: value });
      }
      const fit = linearFit(pts);
      if (!fit) continue;
      const at = (index: number): ChartXY => ({
        x: plot.x + (index + 0.5) * slot,
        y: positionOf(series)(fit.slope * index + fit.intercept),
      });
      scene.primitives.push({
        kind: "line",
        from: at(pts[0]!.x),
        to: at(pts[pts.length - 1]!.x),
        series: series.index,
      });
    }
  }
  return { kind: "scene", scene };
}

/** Ordinary least squares over at least two points with distinct x. */
export function linearFit(
  points: readonly { x: number; y: number }[],
): { slope: number; intercept: number } | undefined {
  const n = points.length;
  if (n < 2) return undefined;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  if (den === 0 || !Number.isFinite(num / den)) return undefined;
  const slope = num / den;
  return { slope, intercept: my - slope * mx };
}
