import type {
  ChartCache,
  ChartDataLabelModel,
  ChartSeriesModel,
  NativeChartModel,
} from "./nativeChartModel.js";
export function cacheSpan(
  cache: ChartCache<number> | ChartCache<string> | undefined,
): number {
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

export function modelPointCount(model: NativeChartModel): number {
  let count = 1;
  for (const series of model.series) {
    count = Math.max(
      count,
      cacheSpan(series.values),
      cacheSpan(series.categories),
      cacheSpan(series.xValues),
    );
  }
  return count;
}

export function cachePointValue<T>(
  cache: ChartCache<T> | undefined,
  index: number,
): T | null {
  const point = cache?.points.find((item) => item.index === index);
  return point?.value ?? null;
}

export function normalizedNumber(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Object.is(value, -0)
      ? 0
      : value
    : null;
}

export function normalizedString(value: string | null): string {
  return typeof value === "string" ? value : "";
}

function sameNumbers(
  left: ChartCache<number> | undefined,
  right: ChartCache<number> | undefined,
  pointCount: number,
): boolean {
  for (let index = 0; index < pointCount; index += 1) {
    if (
      normalizedNumber(cachePointValue(left, index)) !==
      normalizedNumber(cachePointValue(right, index))
    ) {
      return false;
    }
  }
  return true;
}

function sameStrings(
  left: ChartCache<string> | undefined,
  right: ChartCache<string> | undefined,
  pointCount: number,
): boolean {
  for (let index = 0; index < pointCount; index += 1) {
    if (
      normalizedString(cachePointValue(left, index)) !==
      normalizedString(cachePointValue(right, index))
    ) {
      return false;
    }
  }
  return true;
}

export function sameProjectedData(
  actual: NativeChartModel,
  expected: NativeChartModel,
  pointCount: number,
): boolean {
  if (actual.series.length !== expected.series.length) return false;
  for (let i = 0; i < actual.series.length; i += 1) {
    const a = actual.series[i]!;
    const e = expected.series[i]!;
    if (
      a.index !== e.index ||
      a.order !== e.order ||
      (a.name ?? "") !== (e.name ?? "") ||
      (a.formatCode ?? "") !== (e.formatCode ?? "") ||
      !sameNumbers(a.values, e.values, pointCount) ||
      !sameStrings(a.categories, e.categories, pointCount) ||
      !sameNumbers(a.xValues, e.xValues, pointCount)
    ) {
      return false;
    }
  }
  return true;
}

function sameDataLabels(
  left: ChartDataLabelModel | undefined,
  right: ChartDataLabelModel | undefined,
): boolean {
  if (!left || !right) return left === right;
  return (
    left.showValue === right.showValue &&
    left.position === right.position &&
    left.formatCode === right.formatCode
  );
}

export function sameChartMetadata(
  left: NativeChartModel,
  right: NativeChartModel,
): boolean {
  return (
    left.kind === right.kind &&
    left.title === right.title &&
    left.direction === right.direction &&
    left.grouping === right.grouping &&
    left.legendPosition === right.legendPosition &&
    left.externalDataRelationshipId === right.externalDataRelationshipId &&
    left.numberFormat === right.numberFormat &&
    left.firstSliceAngle === right.firstSliceAngle &&
    left.holeSize === right.holeSize &&
    left.varyColors === right.varyColors &&
    left.scatterStyle === right.scatterStyle &&
    sameDataLabels(left.dataLabels, right.dataLabels) &&
    left.axisIds.length === right.axisIds.length &&
    left.axisIds.every((id, index) => id === right.axisIds[index])
  );
}

export interface SeriesPatch {
  source: ChartSeriesModel;
  next: ChartSeriesModel;
  nameChanged: boolean;
  valuesChanged: boolean;
  categoriesChanged: boolean;
  xValuesChanged: boolean;
}

export function compareSeries(
  sourceModel: NativeChartModel,
  nextModel: NativeChartModel,
  pointCount: number,
): SeriesPatch[] | undefined {
  if (sourceModel.series.length !== nextModel.series.length) return undefined;
  const patches: SeriesPatch[] = [];
  for (let i = 0; i < sourceModel.series.length; i += 1) {
    const source = sourceModel.series[i]!;
    const next = nextModel.series[i]!;
    if (
      source.index !== next.index ||
      source.order !== next.order ||
      source.formatCode !== next.formatCode
    ) {
      return undefined;
    }
    const scatter = sourceModel.kind === "scatterChart";
    patches.push({
      source,
      next,
      nameChanged: (source.name ?? "") !== (next.name ?? ""),
      valuesChanged: !sameNumbers(source.values, next.values, pointCount),
      categoriesChanged: scatter
        ? false
        : !sameStrings(source.categories, next.categories, pointCount),
      xValuesChanged: scatter
        ? !sameNumbers(source.xValues, next.xValues, pointCount)
        : false,
    });
  }
  return patches;
}
