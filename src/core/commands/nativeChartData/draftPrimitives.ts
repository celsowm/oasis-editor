import type {
  ChartCache,
  ChartPoint,
  ChartSeriesModel,
} from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartDataDraftSeries } from "./types.js";

/** Bound accepted by the ChartML parser/serializer for `c:idx`/`c:order`. */
export const MAX_SERIES_INDEX = 0xffffffff;

const NUMERIC_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function cacheSpan<T>(cache: ChartCache<T> | undefined): number {
  if (!cache) return 0;
  let span =
    Number.isInteger(cache.count) && (cache.count ?? 0) > 0
      ? (cache.count ?? 0)
      : 0;
  for (const point of cache.points) {
    if (Number.isInteger(point.index) && point.index >= 0) {
      span = Math.max(span, point.index + 1);
    }
  }
  return span;
}

export function pointValue<T>(
  cache: ChartCache<T> | undefined,
  index: number,
): T | null | undefined {
  return cache?.points.find((point) => point.index === index)?.value;
}

export function numberText(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(Object.is(value, -0) ? 0 : value)
    : "";
}

export function categoryText(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

export function parseDraftNumber(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!NUMERIC_PATTERN.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return undefined;
  return Object.is(parsed, -0) ? 0 : parsed;
}

export function hasFormula(series: ChartSeriesModel): boolean {
  return Boolean(
    series.values.formula ||
    series.categories?.formula ||
    series.xValues?.formula,
  );
}

export function buildNumberCache(
  values: readonly (number | null)[],
): ChartCache<number> {
  const points: ChartPoint<number>[] = [];
  values.forEach((value, index): void => {
    if (value !== null) points.push({ index, value });
  });
  return { count: values.length, points };
}

export function buildStringCache(
  values: readonly string[],
): ChartCache<string> {
  const points: ChartPoint<string>[] = [];
  values.forEach((value, index): void => {
    if (value !== "") points.push({ index, value });
  });
  return { count: values.length, points };
}

export function seriesIdentity(series: {
  index: number;
  order: number;
}): string {
  return `${series.index}:${series.order}`;
}

export function cloneSeriesEntry(
  series: NativeChartDataDraftSeries,
): NativeChartDataDraftSeries {
  return {
    ...series,
    values: [...series.values],
    ...(series.categories ? { categories: [...series.categories] } : {}),
    ...(series.xValues ? { xValues: [...series.xValues] } : {}),
  };
}

export function nextSeriesIdentity(
  series: readonly NativeChartDataDraftSeries[],
): {
  index: number;
  order: number;
} | null {
  let maxIndex = -1;
  let maxOrder = -1;
  for (const entry of series) {
    if (Number.isSafeInteger(entry.index) && entry.index > maxIndex) {
      maxIndex = entry.index;
    }
    if (Number.isSafeInteger(entry.order) && entry.order > maxOrder) {
      maxOrder = entry.order;
    }
  }
  const index = maxIndex + 1;
  const order = maxOrder + 1;
  if (
    index > MAX_SERIES_INDEX ||
    order > MAX_SERIES_INDEX ||
    !Number.isSafeInteger(index) ||
    !Number.isSafeInteger(order)
  ) {
    return null;
  }
  return { index, order };
}
