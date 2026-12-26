import type { ChartSeriesModel } from "@/ooxml/word/nativeChartModel.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, linearScale } from "./scales.js";
import { addCategories, addSeriesLegend } from "./scene.js";
import type {
  ChartLayoutResult,
  ChartPrimitiveStyle,
  ChartXY,
} from "./types.js";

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

export interface BoxWhiskerStatistics {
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
export function layoutBoxWhisker({
  model,
  scene,
}: ChartLayoutContext): ChartLayoutResult {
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
  addCategories(scene, groups.categories, centers);
  addSeriesLegend(scene, model);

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
