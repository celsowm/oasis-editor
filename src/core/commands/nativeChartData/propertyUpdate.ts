import { SUPPORTED_KINDS } from "@/ooxml/word/nativeChartModel.js";
import type { EditorState } from "@/core/model.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { canConvertChartKind, convertChartModel } from "./kindConversion.js";
import { nativeChartDataModelEqual } from "./modelEquality.js";
import { isValidChartPropertyUpdate } from "./propertyValidation.js";
import { replaceAuthoredChartModel } from "./replaceModel.js";
import { getEditableAuthoredChart } from "./selection.js";
import type { UpdateNativeChartPropertiesOptions } from "./types.js";

function hasPropertyChange(
  options: UpdateNativeChartPropertiesOptions,
): boolean {
  return (
    options.kind !== undefined ||
    options.title !== undefined ||
    options.direction !== undefined ||
    options.grouping !== undefined ||
    options.legendPosition !== undefined ||
    options.numberFormat !== undefined ||
    options.dataLabels !== undefined ||
    options.firstSliceAngle !== undefined ||
    options.holeSize !== undefined ||
    options.varyColors !== undefined ||
    options.scatterStyle !== undefined ||
    options.style !== undefined ||
    options.valueAxisScale !== undefined ||
    options.trendline !== undefined ||
    options.areaFill !== undefined ||
    options.errorBars !== undefined ||
    options.seriesColor !== undefined
  );
}

function applyPropertyOptions(
  current: NativeChartModel,
  nextKind: NativeChartModel["kind"],
  options: UpdateNativeChartPropertiesOptions,
): NativeChartModel {
  const next =
    nextKind !== current.kind
      ? convertChartModel(current, nextKind)
      : { ...current };
  if (options.title !== undefined) {
    if (options.title === null) delete next.title;
    else next.title = options.title;
  }
  if (options.direction !== undefined) {
    if (options.direction === null) delete next.direction;
    else next.direction = options.direction;
  }
  if (options.grouping !== undefined) {
    if (options.grouping === null) delete next.grouping;
    else next.grouping = options.grouping;
  }
  if (options.legendPosition !== undefined) {
    if (options.legendPosition === null) delete next.legendPosition;
    else next.legendPosition = options.legendPosition;
  }
  if (options.numberFormat !== undefined) {
    if (options.numberFormat === null) delete next.numberFormat;
    else next.numberFormat = options.numberFormat;
  }
  if (options.dataLabels !== undefined) {
    if (options.dataLabels === null) delete next.dataLabels;
    else next.dataLabels = { ...options.dataLabels };
  }
  if (options.firstSliceAngle !== undefined) {
    if (options.firstSliceAngle === null) delete next.firstSliceAngle;
    else next.firstSliceAngle = options.firstSliceAngle;
  }
  if (options.holeSize !== undefined) {
    if (options.holeSize === null) delete next.holeSize;
    else next.holeSize = options.holeSize;
  }
  if (options.varyColors !== undefined) {
    if (options.varyColors === null) delete next.varyColors;
    else next.varyColors = options.varyColors;
  }
  if (options.scatterStyle !== undefined) {
    if (options.scatterStyle === null) delete next.scatterStyle;
    else next.scatterStyle = options.scatterStyle;
  }
  if (options.style !== undefined) {
    if (options.style === null) delete next.style;
    else next.style = { ...options.style };
  }

  if (options.areaFill !== undefined) {
    const style = { ...(next.style ?? {}) };
    if (options.areaFill === null) delete style.areaFill;
    else style.areaFill = options.areaFill.toUpperCase().replace(/^#/, "#");
    if (Object.keys(style).length) next.style = style;
    else delete next.style;
  }
  if (options.seriesColor) {
    const { series: seriesIndex, color } = options.seriesColor;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { seriesColor: _drop, ...rest } = s;
      return color === null
        ? rest
        : { ...rest, seriesColor: color.toUpperCase() };
    });
  }
  if (options.errorBars) {
    const { series: seriesIndex, value } = options.errorBars;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { errorBars: _drop, ...rest } = s;
      return value === null
        ? rest
        : { ...rest, errorBars: { kind: "fixedVal" as const, value } };
    });
  }
  if (options.trendline) {
    const { series: seriesIndex, enabled } = options.trendline;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { trendline: _drop, ...rest } = s;
      return enabled
        ? { ...rest, trendline: { kind: "linear" as const } }
        : rest;
    });
  }
  if (options.valueAxisScale !== undefined) {
    if (options.valueAxisScale === null) delete next.valueAxisScale;
    else next.valueAxisScale = { ...options.valueAxisScale };
  }
  return next;
}

/**
 * Atomically updates an authored chart's model-level properties (title,
 * legend, axes, style, chart type). Returns the identical state object when
 * the selection is ineligible, the chart is source-backed, the payload is
 * empty, or the resulting model equals the current one.
 */
export function updateSelectedNativeChartProperties(
  state: EditorState,
  options: UpdateNativeChartPropertiesOptions,
): EditorState {
  const editable = getEditableAuthoredChart(state);
  if (!editable) return state;
  const { selected, chart } = editable;

  if (
    !hasPropertyChange(options) ||
    !isValidChartPropertyUpdate(chart.model, options)
  ) {
    return state;
  }

  const nextKind =
    options.kind && SUPPORTED_KINDS.has(options.kind)
      ? options.kind
      : chart.model.kind;
  if (
    nextKind !== chart.model.kind &&
    !canConvertChartKind(chart.model.kind, nextKind)
  ) {
    return state;
  }
  const next = applyPropertyOptions(chart.model, nextKind, options);
  if (nativeChartDataModelEqual(chart.model, next)) return state;
  return replaceAuthoredChartModel(state, selected, next);
}
