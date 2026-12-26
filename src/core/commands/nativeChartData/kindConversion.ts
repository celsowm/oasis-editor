import { DEFAULT_NATIVE_CHART_AXIS_IDS } from "@/ooxml/word/nativeChartModel.js";
import type {
  ChartKind,
  ChartSeriesModel,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";

const CARTESIAN_KINDS: ReadonlySet<ChartKind> = new Set([
  "barChart",
  "lineChart",
  "areaChart",
]);
const RADIAL_KINDS: ReadonlySet<ChartKind> = new Set([
  "pieChart",
  "doughnutChart",
]);

/**
 * Determines whether a chart-type conversion is supported for the given
 * source and target kinds. Supported families can convert between cartesian
 * kinds (bar/line/area) and between radial kinds (pie/doughnut). Scatter is
 * isolated. Converting between cartesian and radial resets kind-incompatible
 * metadata.
 */
export function canConvertChartKind(from: ChartKind, to: ChartKind): boolean {
  if (from === to) return true;
  if (CARTESIAN_KINDS.has(from) && CARTESIAN_KINDS.has(to)) return true;
  if (RADIAL_KINDS.has(from) && RADIAL_KINDS.has(to)) return true;
  return false;
}

/**
 * Normalizes a model when changing chart type, preserving series data and
 * dropping kind-incompatible metadata.
 */
export function convertChartModel(
  model: NativeChartModel,
  nextKind: ChartKind,
): NativeChartModel {
  const isCartesian = CARTESIAN_KINDS.has(nextKind);
  const isRadial = RADIAL_KINDS.has(nextKind);
  const isScatter = nextKind === "scatterChart";

  const next: NativeChartModel = {
    kind: nextKind,
    axisIds: isRadial || isScatter ? [] : [...DEFAULT_NATIVE_CHART_AXIS_IDS],
    series: model.series.map((series): ChartSeriesModel => {
      const nextSeries: ChartSeriesModel = {
        index: series.index,
        order: series.order,
        ...(series.name ? { name: series.name } : {}),
        values: { ...series.values },
      };
      if (!isScatter && series.categories) {
        nextSeries.categories = { ...series.categories };
      }
      if (isScatter && series.xValues) {
        nextSeries.xValues = { ...series.xValues };
      }
      if (series.formatCode) nextSeries.formatCode = series.formatCode;
      if (series.seriesColor) nextSeries.seriesColor = series.seriesColor;
      if (series.errorBars && nextKind !== "scatterChart" && !isRadial)
        nextSeries.errorBars = { ...series.errorBars };
      if (series.trendline && nextKind !== "scatterChart" && !isRadial)
        nextSeries.trendline = { ...series.trendline };
      return nextSeries;
    }),
  };

  if (model.title) next.title = model.title;
  if (isCartesian) {
    if (model.direction) next.direction = model.direction;
    if (model.grouping) next.grouping = model.grouping;
  }
  if (isRadial || isScatter) {
    if (model.varyColors !== undefined) next.varyColors = model.varyColors;
  }
  if (isRadial) {
    if (model.firstSliceAngle !== undefined)
      next.firstSliceAngle = model.firstSliceAngle;
    if (model.holeSize !== undefined && nextKind === "doughnutChart")
      next.holeSize = model.holeSize;
  }
  if (isScatter && model.scatterStyle) {
    next.scatterStyle = model.scatterStyle;
  }
  if (model.numberFormat) next.numberFormat = model.numberFormat;
  if (model.dataLabels) next.dataLabels = { ...model.dataLabels };
  if (model.style) next.style = { ...model.style };
  if (model.valueAxisScale) next.valueAxisScale = { ...model.valueAxisScale };
  return next;
}
