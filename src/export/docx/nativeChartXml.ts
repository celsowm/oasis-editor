import {
  DEFAULT_NATIVE_CHART_AXIS_IDS,
  type ChartCache,
  type ChartKind,
  type ChartSeriesModel,
  type NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { isValidValueAxisScale } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartValueAxisScale } from "@/ooxml/word/nativeChartModel.js";
import { escapeXml } from "./xmlUtils.js";

/** DrawingML chart namespace used by generated `word/charts/chartN.xml`. */
export const CHART_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Canonical axis ids for newly authored cartesian charts. */
export const DEFAULT_CHART_AXIS_IDS: readonly [string, string] =
  DEFAULT_NATIVE_CHART_AXIS_IDS;

const LABEL_POSITIONS = new Set(["t", "b", "l", "r", "ctr"]);
const LEGEND_POSITIONS = new Set(["b", "tr", "l", "r", "t"]);
const SCATTER_STYLES = new Set([
  "marker",
  "line",
  "lineMarker",
  "smooth",
  "smoothMarker",
]);
const MAX_FORMAT_CODE = 128;

function isRadialKind(kind: ChartKind): boolean {
  return kind === "pieChart" || kind === "doughnutChart";
}

function serializeNumber(value: number): string {
  if (!Number.isFinite(value) || Object.is(value, -0)) {
    return "0";
  }
  return String(value);
}

function safeFormatCode(value: string | undefined): string | undefined {
  const code = value?.trim();
  return code && code.length <= MAX_FORMAT_CODE ? code : undefined;
}

function axisIds(model: NativeChartModel): readonly [string, string] {
  if (isRadialKind(model.kind)) return DEFAULT_CHART_AXIS_IDS;
  const valid = model.axisIds.filter(
    (id): boolean =>
      /^\d+$/.test(id) && Number(id) >= 0 && Number(id) <= 0xffffffff,
  );
  if (valid.length === 2 && valid[0] !== valid[1]) {
    return [valid[0]!, valid[1]!];
  }
  return DEFAULT_CHART_AXIS_IDS;
}

function resolveDirection(model: NativeChartModel): "bar" | "col" {
  return model.kind === "barChart" && model.direction === "bar" ? "bar" : "col";
}

function resolveGrouping(model: NativeChartModel): string | undefined {
  switch (model.kind) {
    case "barChart":
      return ["clustered", "stacked", "percentStacked"].includes(
        model.grouping ?? "",
      )
        ? model.grouping!
        : "clustered";
    case "lineChart":
    case "areaChart":
      return ["standard", "stacked", "percentStacked"].includes(
        model.grouping ?? "",
      )
        ? model.grouping!
        : "standard";
    default:
      return undefined;
  }
}

function resolveScatterStyle(model: NativeChartModel): string {
  return model.scatterStyle && SCATTER_STYLES.has(model.scatterStyle)
    ? model.scatterStyle
    : "lineMarker";
}

function cacheCount<T>(cache: ChartCache<T>): number {
  let count = cache.count ?? 0;
  for (const point of cache.points) {
    if (Number.isInteger(point.index) && point.index >= 0) {
      count = Math.max(count, point.index + 1);
    }
  }
  return count;
}

function serializeStringCache(cache: ChartCache<string>): string {
  const points = [...cache.points]
    .filter(
      (point): boolean =>
        Number.isInteger(point.index) &&
        point.index >= 0 &&
        point.value !== null,
    )
    .sort((left, right): number => left.index - right.index)
    .map(
      (point): string =>
        `<c:pt idx="${point.index}"><c:v>${escapeXml(point.value ?? "")}</c:v></c:pt>`,
    )
    .join("");
  return `<c:ptCount val="${cacheCount(cache)}"/>${points}`;
}

function serializeNumberCache(cache: ChartCache<number>): string {
  const points = [...cache.points]
    .filter(
      (point): boolean =>
        Number.isInteger(point.index) &&
        point.index >= 0 &&
        typeof point.value === "number" &&
        Number.isFinite(point.value),
    )
    .sort((left, right): number => left.index - right.index)
    .map(
      (point): string =>
        `<c:pt idx="${point.index}"><c:v>${serializeNumber(point.value!)}</c:v></c:pt>`,
    )
    .join("");
  return `<c:ptCount val="${cacheCount(cache)}"/>${points}`;
}

function serializeSeriesColor(series: ChartSeriesModel): string {
  if (!series.seriesColor || !/^#[0-9A-Fa-f]{6}$/.test(series.seriesColor)) {
    return "";
  }
  const hex = series.seriesColor.slice(1).toUpperCase();
  return (
    '<c:spPr><a:solidFill><a:srgbClr val="' + hex + '"/></a:solidFill></c:spPr>'
  );
}

function serializeSeries(
  series: ChartSeriesModel,
  position: number,
  model: NativeChartModel,
): string {
  const index =
    Number.isInteger(series.index) && series.index >= 0
      ? series.index
      : position;
  const order =
    Number.isInteger(series.order) && series.order >= 0
      ? series.order
      : position;
  const parts: string[] = [
    `<c:idx val="${index}"/>`,
    `<c:order val="${order}"/>`,
  ];
  if (series.name !== undefined) {
    parts.push(`<c:tx><c:v>${escapeXml(series.name)}</c:v></c:tx>`);
  }
  parts.push(serializeSeriesColor(series));
  if (model.kind === "scatterChart") {
    const style = resolveScatterStyle(model);
    const symbol = style === "line" || style === "smooth" ? "none" : "circle";
    parts.push(`<c:marker><c:symbol val="${symbol}"/></c:marker>`);
  }
  if (series.trendline?.kind === "linear" && model.kind !== "scatterChart") {
    parts.push(
      '<c:trendline><c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>',
    );
  }
  if (
    series.errorBars?.kind === "fixedVal" &&
    series.errorBars.value > 0 &&
    Number.isFinite(series.errorBars.value) &&
    model.kind !== "scatterChart"
  ) {
    parts.push(
      `<c:errBars><c:errDir val="y"/><c:errBarType val="both"/><c:errValType val="fixedVal"/><c:noEndCap val="0"/><c:val val="${series.errorBars.value}"/></c:errBars>`,
    );
  }
  if (model.kind === "scatterChart") {
    if (series.xValues) {
      parts.push(
        `<c:xVal><c:numLit>${serializeNumberCache(series.xValues)}</c:numLit></c:xVal>`,
      );
    }
    parts.push(
      `<c:yVal><c:numLit>${serializeNumberCache(series.values)}</c:numLit></c:yVal>`,
    );
    const style = resolveScatterStyle(model);
    if (style === "smooth" || style === "smoothMarker") {
      parts.push('<c:smooth val="1"/>');
    }
  } else {
    if (series.categories) {
      parts.push(
        `<c:cat><c:strLit>${serializeStringCache(series.categories)}</c:strLit></c:cat>`,
      );
    }
    parts.push(
      `<c:val><c:numLit>${serializeNumberCache(series.values)}</c:numLit></c:val>`,
    );
  }
  return `<c:ser>${parts.join("")}</c:ser>`;
}

function serializeDataLabels(model: NativeChartModel): string {
  const labels = model.dataLabels;
  if (!labels?.showValue) return "";
  const parts: string[] = [];
  const formatCode =
    safeFormatCode(labels.formatCode) ?? safeFormatCode(model.numberFormat);
  if (formatCode) {
    parts.push(
      `<c:numFmt formatCode="${escapeXml(formatCode)}" sourceLinked="0"/>`,
    );
  }
  if (labels.position && LABEL_POSITIONS.has(labels.position)) {
    parts.push(`<c:dLblPos val="${labels.position}"/>`);
  }
  parts.push(
    '<c:showLegendKey val="0"/>',
    '<c:showVal val="1"/>',
    '<c:showCatName val="0"/>',
    '<c:showSerName val="0"/>',
    '<c:showPercent val="0"/>',
    '<c:showBubbleSize val="0"/>',
  );
  return `<c:dLbls>${parts.join("")}</c:dLbls>`;
}

function serializeChartStyle(model: NativeChartModel): string {
  const style = model.style?.chartStyle;
  if (!style || !/^\d+$/.test(style)) return "";
  return `<c:chartStyle><c:val val="${style}"/></c:chartStyle>`;
}

function serializeChartGroup(
  model: NativeChartModel,
  axes: readonly [string, string],
): string {
  const series = model.series
    .map((item, position): string => serializeSeries(item, position, model))
    .join("");
  const chartStyle = serializeChartStyle(model);
  const vary =
    model.varyColors === undefined
      ? ""
      : `<c:varyColors val="${model.varyColors ? "1" : "0"}"/>`;
  const labels = serializeDataLabels(model);
  switch (model.kind) {
    case "barChart":
      return `<c:barChart>${chartStyle}<c:barDir val="${resolveDirection(model)}"/><c:grouping val="${resolveGrouping(model)}"/>${vary}${series}${labels}<c:gapWidth val="150"/><c:axId val="${axes[0]}"/><c:axId val="${axes[1]}"/></c:barChart>`;
    case "lineChart":
      return `<c:lineChart>${chartStyle}<c:grouping val="${resolveGrouping(model)}"/>${vary}${series}${labels}<c:marker val="1"/><c:axId val="${axes[0]}"/><c:axId val="${axes[1]}"/></c:lineChart>`;
    case "areaChart":
      return `<c:areaChart>${chartStyle}<c:grouping val="${resolveGrouping(model)}"/>${vary}${series}${labels}<c:axId val="${axes[0]}"/><c:axId val="${axes[1]}"/></c:areaChart>`;
    case "bubbleChart":
      // Import-only family: its source part is preserved, never rewritten.
      throw new Error("bubble-chart-is-not-authorable");
    case "stockChart":
      // Import-only family: its source part is preserved, never rewritten.
      throw new Error("stock-chart-is-not-authorable");
    case "waterfallChart":
      // Import-only chartEx family: its source part is preserved, never rewritten.
      throw new Error("waterfall-chart-is-not-authorable");
    case "funnelChart":
      // Import-only chartEx family: its source part is preserved, never rewritten.
      throw new Error("funnel-chart-is-not-authorable");
    case "histogramChart":
      // Import-only chartEx family: its source part is preserved, never rewritten.
      throw new Error("histogram-chart-is-not-authorable");
    case "paretoChart":
      // Import-only chartEx family: its source part is preserved, never rewritten.
      throw new Error("pareto-chart-is-not-authorable");
    case "treemapChart":
      throw new Error("treemap-chart-is-not-authorable");
    case "sunburstChart":
      throw new Error("sunburst-chart-is-not-authorable");
    case "boxWhiskerChart":
      // Import-only chartEx family: its source part is preserved, never rewritten.
      throw new Error("box-whisker-chart-is-not-authorable");
    case "radarChart":
      return `<c:radarChart>${chartStyle}<c:radarStyle val="${model.radarStyle === "filled" || model.radarStyle === "marker" ? model.radarStyle : "standard"}"/>${vary}${series}${labels}<c:axId val="${axes[0]}"/><c:axId val="${axes[1]}"/></c:radarChart>`;
    case "scatterChart":
      return `<c:scatterChart>${chartStyle}<c:scatterStyle val="${resolveScatterStyle(model)}"/>${vary}${series}${labels}<c:axId val="${axes[0]}"/><c:axId val="${axes[1]}"/></c:scatterChart>`;
    case "pieChart":
      return `<c:pieChart>${chartStyle}${vary}${series}${labels}<c:firstSliceAng val="${Math.max(0, Math.min(360, Math.round(model.firstSliceAngle ?? 0)))}"/></c:pieChart>`;
    case "doughnutChart":
      return `<c:doughnutChart>${chartStyle}${vary}${series}${labels}<c:firstSliceAng val="${Math.max(0, Math.min(360, Math.round(model.firstSliceAngle ?? 0)))}"/><c:holeSize val="${Math.max(10, Math.min(90, Math.round(model.holeSize ?? 50)))}"/></c:doughnutChart>`;
  }
}

function serializeCategoryAxis(
  axId: string,
  crossAx: string,
  position: "b" | "l",
  visible: boolean,
  title?: string,
): string {
  return (
    `<c:catAx><c:axId val="${axId}"/>` +
    '<c:scaling><c:orientation val="minMax"/></c:scaling>' +
    `<c:delete val="${visible ? "0" : "1"}"/>` +
    `<c:axPos val="${position}"/>` +
    '<c:majorTickMark val="out"/>' +
    '<c:minorTickMark val="none"/>' +
    '<c:tickLblPos val="nextTo"/>' +
    `<c:crossAx val="${crossAx}"/>` +
    '<c:crosses val="autoZero"/>' +
    '<c:auto val="1"/>' +
    '<c:lblAlgn val="ctr"/>' +
    '<c:lblOffset val="100"/>' +
    '<c:noMultiLvlLbl val="0"/>' +
    (title
      ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${escapeXml(title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>`
      : "") +
    "</c:catAx>"
  );
}

function serializeValueAxis(options: {
  axId: string;
  crossAx: string;
  position: "b" | "l";
  formatCode?: string;
  crossBetween: "between" | "midCat";
  majorGridlines?: boolean;
  visible?: boolean;
  title?: string;
  scale?: NativeChartValueAxisScale;
}): string {
  const scale =
    options.scale && isValidValueAxisScale(options.scale)
      ? options.scale
      : undefined;
  return (
    `<c:valAx><c:axId val="${options.axId}"/>` +
    "<c:scaling>" +
    (scale?.logBase !== undefined
      ? `<c:logBase val="${scale.logBase}"/>`
      : "") +
    '<c:orientation val="minMax"/>' +
    (scale?.max !== undefined ? `<c:max val="${scale.max}"/>` : "") +
    (scale?.min !== undefined ? `<c:min val="${scale.min}"/>` : "") +
    "</c:scaling>" +
    `<c:delete val="${options.visible !== false ? "0" : "1"}"/>` +
    `<c:axPos val="${options.position}"/>` +
    (options.majorGridlines ? "<c:majorGridlines/>" : "") +
    (options.formatCode
      ? `<c:numFmt formatCode="${escapeXml(options.formatCode)}" sourceLinked="0"/>`
      : "") +
    '<c:majorTickMark val="out"/>' +
    '<c:minorTickMark val="none"/>' +
    '<c:tickLblPos val="nextTo"/>' +
    `<c:crossAx val="${options.crossAx}"/>` +
    '<c:crosses val="autoZero"/>' +
    `<c:crossBetween val="${options.crossBetween}"/>` +
    (scale?.majorUnit !== undefined
      ? `<c:majorUnit val="${scale.majorUnit}"/>`
      : "") +
    (options.title
      ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${escapeXml(options.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>`
      : "") +
    "</c:valAx>"
  );
}

function serializeAxes(
  model: NativeChartModel,
  axes: readonly [string, string],
): string {
  if (isRadialKind(model.kind)) return "";
  const formatCode = safeFormatCode(model.numberFormat);
  const catVisible = model.style?.axes?.category?.visible ?? true;
  const valVisible = model.style?.axes?.value?.visible ?? true;
  const catTitle = model.style?.axes?.category?.title;
  const valTitle = model.style?.axes?.value?.title;
  const gridlines = model.style?.gridlines?.visible ?? true;
  if (model.kind === "scatterChart") {
    return (
      serializeValueAxis({
        axId: axes[0],
        crossAx: axes[1],
        position: "b",
        crossBetween: "midCat",
        visible: valVisible,
        title: valTitle,
      }) +
      serializeValueAxis({
        axId: axes[1],
        crossAx: axes[0],
        position: "l",
        formatCode,
        crossBetween: "midCat",
        majorGridlines: gridlines,
        visible: valVisible,
        title: valTitle,
        scale: model.valueAxisScale,
      })
    );
  }
  const horizontal =
    model.kind === "barChart" && resolveDirection(model) === "bar";
  return (
    serializeCategoryAxis(
      axes[0],
      axes[1],
      horizontal ? "l" : "b",
      catVisible,
      catTitle,
    ) +
    serializeValueAxis({
      axId: axes[1],
      crossAx: axes[0],
      position: horizontal ? "b" : "l",
      formatCode,
      crossBetween: "between",
      majorGridlines: gridlines,
      visible: valVisible,
      title: valTitle,
      scale: model.valueAxisScale,
    })
  );
}

function serializeTitle(title: string | undefined, visible: boolean): string {
  if (!visible) {
    return '<c:autoTitleDeleted val="1"/>';
  }
  if (!title) {
    return '<c:autoTitleDeleted val="1"/>';
  }
  return (
    "<c:title><c:tx><c:rich>" +
    `<a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1400" b="1"/><a:t>${escapeXml(title)}</a:t></a:r></a:p>` +
    "</c:rich></c:tx>" +
    '<c:overlay val="0"/>' +
    "</c:title>" +
    '<c:autoTitleDeleted val="0"/>'
  );
}

function serializeLegend(
  position: string | undefined,
  visible: boolean,
): string {
  if (!visible) {
    return '<c:legend><c:delete val="1"/></c:legend>';
  }
  if (!position || !LEGEND_POSITIONS.has(position)) return "";
  return `<c:legend><c:legendPos val="${position}"/><c:overlay val="0"/></c:legend>`;
}

/**
 * OX-021 F: deterministic literal-cache ChartML serializer for authored
 * charts. Emits only projected chart families and cached values; no workbook
 * relationship is created (embedded workbook synchronization is deferred to H).
 */
export function serializeNativeChartXml(model: NativeChartModel): string {
  const axes = axisIds(model);
  const group = serializeChartGroup(model, axes);
  const plotArea = `<c:plotArea><c:layout/>${group}${serializeAxes(model, axes)}</c:plotArea>`;
  const titleVisible = model.style?.title?.visible ?? true;
  const legendVisible = model.style?.legend?.visible ?? true;
  const areaFill = model.style?.areaFill;
  const chart = `<c:chart>${serializeTitle(model.title, titleVisible)}${plotArea}${serializeLegend(model.legendPosition, legendVisible)}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<c:chartSpace xmlns:c="${CHART_NS}" xmlns:a="${A_NS}" xmlns:r="${R_NS}">` +
    '<c:roundedCorners val="0"/>' +
    chart +
    (areaFill && /^#[0-9A-Fa-f]{6}$/.test(areaFill)
      ? `<c:spPr><a:solidFill><a:srgbClr val="${areaFill.slice(1).toUpperCase()}"/></a:solidFill></c:spPr>`
      : "") +
    "</c:chartSpace>"
  );
}
