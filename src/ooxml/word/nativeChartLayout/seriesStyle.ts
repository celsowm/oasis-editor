import type { ChartPrimitiveStyle } from "./types.js";
import type { ChartSeriesModel } from "../nativeChartModel.js";

/** Resolve series and per-point paint overrides into primitive style fields. */
export function seriesPrimitiveStyle(
  series: ChartSeriesModel,
  point?: number,
): ChartPrimitiveStyle {
  const pointFill =
    point === undefined ? undefined : series.pointColors?.[point];
  const pointStroke =
    point === undefined ? undefined : series.pointLineColors?.[point];
  const fillColor = series.seriesFillNone
    ? null
    : (pointFill ?? series.seriesColor);
  const strokeColor = series.seriesLineNone
    ? null
    : (pointStroke ?? series.seriesLineColor);
  return {
    ...(fillColor !== undefined ? { fillColor } : {}),
    ...(strokeColor !== undefined ? { strokeColor } : {}),
    ...(series.seriesLineWidthPt !== undefined
      ? { strokeWidth: series.seriesLineWidthPt * (96 / 72) }
      : {}),
  };
}
