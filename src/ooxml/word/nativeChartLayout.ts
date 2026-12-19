import type {
  ChartCache,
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

export type ChartPrimitive =
  | { kind: "rect"; box: ChartBox; series: number; point: number }
  | { kind: "line"; from: ChartXY; to: ChartXY; series: number }
  | {
      kind: "marker";
      center: ChartXY;
      radius: number;
      series: number;
      point: number;
    }
  | {
      kind: "sector";
      center: ChartXY;
      radius: number;
      innerRadius: number;
      startAngle: number;
      endAngle: number;
      series: number;
      point: number;
    };

export interface ChartScene {
  bounds: ChartBox;
  plot: ChartBox;
  title?: string;
  orientation: "vertical" | "horizontal" | "radial";
  ticks: { value: number; position: number }[];
  categories: { index: number; text: string; position: number }[];
  legend: { series: number; point?: number; text: string }[];
  primitives: ChartPrimitive[];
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

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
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
  let angle = -Math.PI / 2;
  for (const [i, point] of positive.entries()) {
    const endAngle =
      i === positive.length - 1
        ? -Math.PI / 2 + TAU
        : angle + (TAU * (point.value! / max)) / total;
    scene.primitives.push({
      kind: "sector",
      center,
      radius,
      innerRadius: model.kind === "doughnutChart" ? radius * 0.5 : 0,
      startAngle: angle,
      endAngle,
      series: series.index,
      point: point.index,
    });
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

/**
 * Local CSS-pixel geometry only. No DOM, Canvas, PDF or font dependency.
 * Auto axes, gap behavior and hole size are provisional defaults, not Word
 * fidelity claims. The original chart remains source-backed.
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
  const isRadial = model.kind === "pieChart" || model.kind === "doughnutChart";
  const isBar = model.kind === "barChart";
  const isLine = model.kind === "lineChart";
  if (!isRadial && !isBar && !isLine) {
    return unsupported("layout-family-not-supported");
  }
  if (
    model.grouping &&
    model.grouping !== "clustered" &&
    model.grouping !== "standard"
  ) {
    return unsupported("layout-grouping-not-supported");
  }
  const count = Math.max(
    ...model.series.map((series) =>
      Math.max(extent(series.values), extent(series.categories)),
    ),
  );
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_CATEGORIES ||
    count * model.series.length > MAX_POINTS
  ) {
    return unsupported("layout-point-limit");
  }

  const horizontal = isBar && model.direction === "bar";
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
  };
  if (isRadial) return radial(model, scene);

  const values = model.series.map((series) => indexed(series.values));
  const all: number[] = [];
  for (const data of values) {
    for (const value of data.values()) if (finite(value)) all.push(value);
  }
  if (!all.length) return unsupported("empty-cartesian-data");

  // Normalize before subtraction so opposite finite extremes cannot overflow.
  let magnitude = 0;
  for (const value of all) magnitude = Math.max(magnitude, Math.abs(value));
  if (magnitude === 0) magnitude = 1;
  let low = 0;
  let high = 0;
  for (const value of all) {
    low = Math.min(low, value / magnitude);
    high = Math.max(high, value / magnitude);
  }
  if (low === high) high = 1;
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
  scene.ticks = ticks.map((value) => ({ value, position: position(value) }));

  const slot = (horizontal ? plot.height : plot.width) / count;
  const categoryMaps = model.series.map((series) => indexed(series.categories));
  for (let index = 0; index < count; index += 1) {
    const text = categoryMaps
      .map((categories) => categories.get(index))
      .find((item) => item != null);
    scene.categories.push({
      index,
      text: text ?? String(index + 1),
      position: (horizontal ? plot.y : plot.x) + (index + 0.5) * slot,
    });
  }
  if (model.legendPosition) {
    scene.legend = model.series.map((series) => ({
      series: series.index,
      text: series.name ?? String(series.index + 1),
    }));
  }

  const zero = position(0);
  const barWidth = (slot * 0.8) / model.series.length;
  for (const [seriesPosition, series] of model.series.entries()) {
    const data = values[seriesPosition]!;
    let previous: ChartXY | undefined;
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) {
        previous = undefined;
        continue;
      }
      const center = (horizontal ? plot.y : plot.x) + (index + 0.5) * slot;
      const offset = center - slot * 0.4 + seriesPosition * barWidth;
      const coordinate = position(value);
      if (isBar) {
        scene.primitives.push({
          kind: "rect",
          series: series.index,
          point: index,
          box: horizontal
            ? {
                x: Math.min(zero, coordinate),
                y: offset,
                width: Math.abs(coordinate - zero),
                height: barWidth,
              }
            : {
                x: offset,
                y: Math.min(zero, coordinate),
                width: barWidth,
                height: Math.abs(coordinate - zero),
              },
        });
      } else {
        const current = { x: center, y: coordinate };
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
        previous = current;
      }
    }
  }
  return { kind: "scene", scene };
}
