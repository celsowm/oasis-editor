import { isValidValueAxisScale } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import type { UpdateNativeChartPropertiesOptions } from "./types.js";

function isValidHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value);
}

function supportsSeriesAnnotations(model: NativeChartModel): boolean {
  const family = model.kind === "barChart" || model.kind === "lineChart";
  const stacked =
    model.grouping === "stacked" || model.grouping === "percentStacked";
  return family && !stacked;
}

export function isValidChartPropertyUpdate(
  model: NativeChartModel,
  options: UpdateNativeChartPropertiesOptions,
): boolean {
  if (options.seriesColor) {
    const { series: target, color } = options.seriesColor;
    if (!model.series.some((s) => s.index === target)) return false;
    if (color !== null && !isValidHexColor(color)) return false;
  }
  if (options.errorBars) {
    const target = model.series.find(
      (s) => s.index === options.errorBars!.series,
    );
    const v = options.errorBars.value;
    if (!target || !supportsSeriesAnnotations(model)) return false;
    if (v !== null && !(Number.isFinite(v) && v > 0)) return false;
  }
  if (
    typeof options.areaFill === "string" &&
    !isValidHexColor(options.areaFill)
  )
    return false;
  if (
    options.style?.areaFill !== undefined &&
    !isValidHexColor(options.style.areaFill)
  )
    return false;
  if (options.trendline) {
    const target = model.series.find(
      (s) => s.index === options.trendline!.series,
    );
    if (!target || !supportsSeriesAnnotations(model)) return false;
  }
  if (options.valueAxisScale && !isValidValueAxisScale(options.valueAxisScale))
    return false;
  if (options.valueAxisScale?.logBase !== undefined) {
    const nonPositive = model.series.some((series) =>
      series.values.points.some((p) => p.value !== null && !(p.value > 0)),
    );
    if (nonPositive) return false;
  }
  return true;
}
