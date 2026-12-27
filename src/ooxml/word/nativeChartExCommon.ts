import { type Element as XmlElement } from "@xmldom/xmldom";
import {
  NATIVE_CHART_MAX_POINTS,
  isValidValueAxisScale,
  type ChartCache,
  type ChartDataLabelModel,
  type ChartLabelPosition,
  type ChartPoint,
  type ChartSeriesModel,
  type NativeChartModel,
  type NativeChartParseResult,
  type NativeChartStyleConfig,
  type NativeChartValueAxisScale,
} from "./nativeChartModel.js";
export const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const MAX_FORMAT_CODE = 128;
export const NUMERIC_VALUE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function children(parent: XmlElement, name?: string): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) {
      const element = node as XmlElement;
      if (
        element.namespaceURI === CX &&
        (!name || element.localName === name)
      ) {
        result.push(element);
      }
    }
  }
  return result;
}

export function child(
  parent: XmlElement,
  name: string,
): XmlElement | undefined {
  return children(parent, name)[0];
}

export function unsigned(
  raw: string | null | undefined,
  limit: number,
  reason = "invalid-index-or-count",
): number {
  if (raw == null || !/^\d+$/.test(raw)) throw new Error(reason);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > limit) {
    throw new Error("index-or-count-limit");
  }
  return value;
}

export function booleanAttr(
  element: XmlElement | undefined,
  name: string,
): boolean | undefined {
  const raw = element?.getAttribute(name);
  if (raw == null || raw.trim() === "") return undefined;
  if (/^(?:1|true)$/i.test(raw.trim())) return true;
  if (/^(?:0|false)$/i.test(raw.trim())) return false;
  throw new Error("invalid-chartex-boolean");
}

export function formatCode(
  element: XmlElement | undefined,
): string | undefined {
  const code = element?.getAttribute("formatCode")?.trim();
  return code && code.length <= MAX_FORMAT_CODE ? code : undefined;
}

export function numeric(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed || !NUMERIC_VALUE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function stringValue(text: string): string | null {
  return text.trim() === "" ? null : text;
}

function numericAttr(
  element: XmlElement | undefined,
  name: string,
): number | undefined {
  const raw = element?.getAttribute(name)?.trim();
  if (!raw || raw === "auto" || !NUMERIC_VALUE.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function assertAllowedAttributes(
  element: XmlElement,
  allowed: ReadonlySet<string>,
): void {
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name;
    if (name === "xmlns" || name.startsWith("xmlns:")) continue;
    if (attribute.namespaceURI || !allowed.has(attribute.localName ?? name)) {
      throw new Error("unsupported-chartex-layout-properties");
    }
  }
}

export function textOf(node: XmlElement | undefined): string | undefined {
  if (!node) return undefined;
  const txData = child(node, "txData");
  if (txData) {
    const value = child(txData, "v")?.textContent;
    return value && value.length ? value : undefined;
  }
  const rich = child(node, "rich");
  if (rich) {
    const value = Array.from(rich.getElementsByTagNameNS(A, "t"))
      .map((item) => item.textContent ?? "")
      .join("");
    return value.length ? value : undefined;
  }
  const value = child(node, "v")?.textContent;
  return value && value.length ? value : undefined;
}

/** Read a solid sRGB fill from a chartEx `cx:spPr`. */
function colorOverride(spPr: XmlElement | undefined): string | undefined {
  if (!spPr) return undefined;
  const solidFill = Array.from(spPr.childNodes).find(
    (n): n is XmlElement =>
      n.nodeType === 1 &&
      (n as XmlElement).namespaceURI === A &&
      (n as XmlElement).localName === "solidFill",
  );
  if (!solidFill) return undefined;
  const srgb = Array.from(solidFill.childNodes).find(
    (n): n is XmlElement =>
      n.nodeType === 1 && (n as XmlElement).localName === "srgbClr",
  );
  const val = srgb?.getAttribute("val");
  if (!val || !/^[0-9A-Fa-f]{6}$/.test(val)) return undefined;
  return `#${val.toUpperCase()}`;
}

/** Direct DrawingML (`a:`) children of an element, optionally by local name. */
function drawingChildren(parent: XmlElement, name?: string): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) {
      const element = node as XmlElement;
      if (element.namespaceURI === A && (!name || element.localName === name)) {
        result.push(element);
      }
    }
  }
  return result;
}

function drawingChild(
  parent: XmlElement | undefined,
  name: string,
): XmlElement | undefined {
  return parent ? drawingChildren(parent, name)[0] : undefined;
}

function solidFillColor(element: XmlElement | undefined): string | undefined {
  if (!element) return undefined;
  const srgb = Array.from(element.childNodes).find(
    (n): n is XmlElement =>
      n.nodeType === 1 && (n as XmlElement).localName === "srgbClr",
  );
  const val = srgb?.getAttribute("val");
  if (!val || !/^[0-9A-Fa-f]{6}$/.test(val)) return undefined;
  return `#${val.toUpperCase()}`;
}

/** Read a solid line colour (`a:ln/a:solidFill/a:srgbClr`) from `cx:spPr`. */
export function lineColorOverride(
  spPr: XmlElement | undefined,
): string | undefined {
  if (!spPr) return undefined;
  const line = drawingChild(spPr, "ln");
  if (!line) return colorOverride(spPr);
  return solidFillColor(drawingChild(line, "solidFill"));
}

interface ParsedSeriesShape {
  fillColor?: string;
  fillNone?: boolean;
  lineColor?: string;
  lineNone?: boolean;
  lineWidthPt?: number;
}

/** Read box-and-whisker series fill/outline overrides from `cx:spPr`. */
export function parseSeriesShape(
  spPr: XmlElement | undefined,
): ParsedSeriesShape {
  if (!spPr) return {};
  const parsed: ParsedSeriesShape = {};
  const solidFill = drawingChild(spPr, "solidFill");
  const fillColor = solidFillColor(solidFill);
  if (fillColor) parsed.fillColor = fillColor;
  else if (drawingChild(spPr, "noFill")) parsed.fillNone = true;
  const line = drawingChild(spPr, "ln");
  if (line) {
    const lineNoFill = drawingChild(line, "noFill");
    const lineSolidFill = drawingChild(line, "solidFill");
    if (lineNoFill && lineSolidFill) {
      throw new Error("invalid-chartex-series-style");
    }
    if (lineNoFill) parsed.lineNone = true;
    else {
      const lineColor = solidFillColor(lineSolidFill);
      if (lineColor) parsed.lineColor = lineColor;
    }
    if (line.hasAttribute("w")) {
      const raw = line.getAttribute("w")?.trim() ?? "";
      if (!NUMERIC_VALUE.test(raw)) {
        throw new Error("invalid-chartex-series-style");
      }
      const emu = Number(raw);
      if (!Number.isFinite(emu) || emu < 0) {
        throw new Error("invalid-chartex-series-style");
      }
      parsed.lineWidthPt = emu / 12700;
    }
  }
  return parsed;
}

export function dimensionCache<T>(
  dimension: XmlElement,
  convert: (text: string) => T | null,
  options: { numericFormat?: boolean } = {},
): ChartCache<T> {
  const levels = children(dimension, "lvl");
  if (levels.length === 0) throw new Error("missing-chartex-cache");
  if (levels.length !== 1)
    throw new Error("unsupported-chartex-multilevel-cache");
  return levelCache(levels[0]!, convert, options);
}

export function levelCache<T>(
  level: XmlElement,
  convert: (text: string) => T | null,
  options: { numericFormat?: boolean } = {},
): ChartCache<T> {
  const count = unsigned(
    level.getAttribute("ptCount"),
    NATIVE_CHART_MAX_POINTS,
    "invalid-pt-count",
  );
  const entries = children(level, "pt");
  if (entries.length > NATIVE_CHART_MAX_POINTS) throw new Error("point-limit");
  const points: ChartPoint<T>[] = [];
  const seen = new Set<number>();
  for (const entry of entries) {
    const index = unsigned(
      entry.getAttribute("idx"),
      NATIVE_CHART_MAX_POINTS - 1,
    );
    if (seen.has(index) || index >= count) {
      throw new Error("duplicate-or-out-of-range-point");
    }
    seen.add(index);
    points.push({ index, value: convert(entry.textContent ?? "") });
  }
  points.sort((a, b) => a.index - b.index);
  const code = options.numericFormat ? formatCode(level) : undefined;
  return {
    count,
    ...(code ? { formatCode: code } : {}),
    points,
  };
}

export function cacheSpan<T>(cache: ChartCache<T> | undefined): number {
  let count = cache?.count ?? 0;
  for (const point of cache?.points ?? []) {
    count = Math.max(count, point.index + 1);
  }
  return count;
}

const LABEL_POSITIONS: Record<string, ChartLabelPosition> = {
  b: "b",
  ctr: "ctr",
  inBase: "b",
  inEnd: "ctr",
  l: "l",
  r: "r",
  t: "t",
};

export function dataLabelsModel(
  series: XmlElement,
  boxWhisker = false,
): ChartDataLabelModel | undefined {
  const labels = child(series, "dataLabels");
  if (!labels) return undefined;
  if (
    children(labels, "dataLabel").length ||
    children(labels, "dataLabelHidden").length
  ) {
    throw new Error("unsupported-chartex-data-label-overrides");
  }
  const visibility = child(labels, "visibility");
  if (
    booleanAttr(visibility, "seriesName") === true ||
    booleanAttr(visibility, "categoryName") === true
  ) {
    throw new Error("unsupported-chartex-data-label-content");
  }
  const showValue = booleanAttr(visibility, "value");
  if (boxWhisker) {
    // Without a visibility element chartEx shows the value label.
    if (showValue === false) return undefined;
  } else if (showValue !== true) {
    return undefined;
  }
  const rawPosition = labels.getAttribute("pos") ?? undefined;
  if (boxWhisker) {
    if (rawPosition && rawPosition !== "r") {
      throw new Error("unsupported-chartex-data-label-position");
    }
    const code = formatCode(child(labels, "numFmt"));
    return {
      showValue: true,
      ...(rawPosition ? { position: "r" as const } : {}),
      ...(code ? { formatCode: code } : {}),
    };
  }
  if (
    rawPosition &&
    rawPosition !== "outEnd" &&
    !Object.prototype.hasOwnProperty.call(LABEL_POSITIONS, rawPosition)
  ) {
    throw new Error("unsupported-chartex-data-label-position");
  }
  const position =
    rawPosition && rawPosition !== "outEnd"
      ? LABEL_POSITIONS[rawPosition]
      : undefined;
  const code = formatCode(child(labels, "numFmt"));
  return {
    showValue: true,
    ...(position ? { position } : {}),
    ...(code ? { formatCode: code } : {}),
  };
}

function axisStyle(axis: XmlElement | undefined): {
  visible?: boolean;
  title?: string;
} {
  if (!axis) return {};
  const hidden = booleanAttr(axis, "hidden");
  const tickLabels = child(axis, "tickLabels");
  const visible =
    hidden !== undefined ? !hidden : tickLabels ? true : undefined;
  const title = textOf(
    child(axis, "title") ? child(child(axis, "title")!, "tx") : undefined,
  );
  return {
    ...(visible === undefined ? {} : { visible }),
    ...(title ? { title } : {}),
  };
}

export interface ChartExInput {
  root: XmlElement;
  chart: XmlElement;
  plot: XmlElement;
  seriesNodes: XmlElement[];
  dataById: Map<number, XmlElement>;
  externalDataRelationshipId?: string;
}

interface ChartAxes {
  axisIds: string[];
  categoryAxis: XmlElement | undefined;
  valueAxes: XmlElement[];
  categoryGapWidth: number | undefined;
}

interface SeriesAxes {
  axisIds: string[];
  categoryAxis: XmlElement | undefined;
  valueAxis: XmlElement | undefined;
}

interface SeriesData {
  seriesNode: XmlElement;
  categories: ChartCache<string> | undefined;
  values: ChartCache<number>;
}

export function readAxes(plot: XmlElement): ChartAxes {
  const axes = children(plot, "axis");
  const axisIds: string[] = [];
  const valueAxes: XmlElement[] = [];
  let categoryAxis: XmlElement | undefined;
  for (const axis of axes) {
    const id = unsigned(axis.getAttribute("id"), 0xffffffff);
    const idText = String(id);
    if (axisIds.includes(idText)) {
      throw new Error("duplicate-chartex-axis-id");
    }
    axisIds.push(idText);
    const hasCategoryScaling = Boolean(child(axis, "catScaling"));
    const hasValueScaling = Boolean(child(axis, "valScaling"));
    if (hasCategoryScaling === hasValueScaling) {
      throw new Error("unsupported-chartex-axis-scaling");
    }
    if (hasCategoryScaling) {
      if (categoryAxis) {
        throw new Error("ambiguous-chartex-category-axis");
      }
      categoryAxis = axis;
    } else {
      valueAxes.push(axis);
    }
  }
  let categoryGapWidth: number | undefined;
  if (categoryAxis) {
    const raw = child(categoryAxis, "catScaling")
      ?.getAttribute("gapWidth")
      ?.trim();
    if (raw && NUMERIC_VALUE.test(raw)) {
      const value = Number(raw);
      if (Number.isFinite(value)) categoryGapWidth = value;
    }
  }

  return { axisIds, categoryAxis, valueAxes, categoryGapWidth };
}

export function readSeriesAxisIds(
  seriesNode: XmlElement,
  axisIds: string[],
): string[] {
  const seriesAxisIds: string[] = [];
  for (const axisIdNode of children(seriesNode, "axisId")) {
    const text = (axisIdNode.textContent ?? "").trim();
    const raw = text || axisIdNode.getAttribute("val") || null;
    const id = String(unsigned(raw, 0xffffffff));
    if (!axisIds.includes(id)) {
      throw new Error("unknown-chartex-axis-id");
    }
    seriesAxisIds.push(id);
  }

  return seriesAxisIds;
}

export function readScale(
  axis: XmlElement,
): NativeChartValueAxisScale | undefined {
  const scaling = child(axis, "valScaling")!;
  const parsedScale: NativeChartValueAxisScale = {};
  const scaleMin = numericAttr(scaling, "min");
  const scaleMax = numericAttr(scaling, "max");
  const scaleUnit = numericAttr(scaling, "majorUnit");
  if (scaleMin !== undefined) parsedScale.min = scaleMin;
  if (scaleMax !== undefined) parsedScale.max = scaleMax;
  if (scaleUnit !== undefined) parsedScale.majorUnit = scaleUnit;

  return Object.keys(parsedScale).length && isValidValueAxisScale(parsedScale)
    ? parsedScale
    : undefined;
}

export function readPresentation(
  input: ChartExInput,
  categoryAxis: XmlElement | undefined,
  valueAxis: XmlElement | undefined,
  cacheFormat: string | undefined,
): Pick<
  NativeChartModel,
  | "title"
  | "legendPosition"
  | "externalDataRelationshipId"
  | "numberFormat"
  | "style"
  | "valueAxisScale"
> {
  const { root, chart, externalDataRelationshipId } = input;
  const valueAxisScale = valueAxis ? readScale(valueAxis) : undefined;
  const numberFormat =
    (valueAxis ? formatCode(child(valueAxis, "numFmt")) : undefined) ??
    cacheFormat;
  const gridlines =
    valueAxis && child(valueAxis, "majorGridlines") ? true : undefined;
  const legendNode = child(chart, "legend");
  let legendPosition: string | undefined;
  if (legendNode) {
    const pos = legendNode.getAttribute("pos") || "r";
    if (!["l", "t", "r", "b"].includes(pos)) {
      throw new Error("unsupported-legend-position");
    }
    legendPosition = pos;
  }

  const titleNode = child(chart, "title");
  const title = titleNode ? textOf(child(titleNode, "tx")) : undefined;
  const style: NativeChartStyleConfig = {};
  const areaFill = colorOverride(child(root, "spPr"));
  if (areaFill) style.areaFill = areaFill;
  if (titleNode) {
    style.title = {
      visible: Boolean(title),
      ...(title ? { text: title } : {}),
    };
  }
  if (legendNode) {
    style.legend = {
      visible: true,
      ...(legendPosition ? { position: legendPosition } : {}),
    };
  }
  const categoryAxisStyle = axisStyle(categoryAxis);
  const valueAxisStyle = axisStyle(valueAxis);
  if (categoryAxis || valueAxis || gridlines !== undefined) {
    style.axes = {
      ...(categoryAxis ? { category: categoryAxisStyle } : {}),
      ...(valueAxis ? { value: valueAxisStyle } : {}),
      ...(gridlines !== undefined ? { gridlines: { visible: gridlines } } : {}),
    };
  }

  return {
    ...(title ? { title } : {}),
    ...(legendPosition ? { legendPosition } : {}),
    ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
    ...(numberFormat ? { numberFormat } : {}),
    ...(Object.keys(style).length ? { style } : {}),
    ...(valueAxisScale ? { valueAxisScale } : {}),
  };
}

export function validateSeries(seriesNode: XmlElement): void {
  if (booleanAttr(seriesNode, "hidden") === true) {
    throw new Error("unsupported-chartex-hidden-series");
  } else if (
    children(seriesNode, "valueColors").length ||
    children(seriesNode, "valueColorPositions").length ||
    children(seriesNode, "dataPt").length
  ) {
    throw new Error("unsupported-chartex-series-styling");
  }
}

export function resolveSeriesData(
  input: ChartExInput,
  seriesNode: XmlElement,
): XmlElement {
  const { dataById } = input;
  const dataIdNode = child(seriesNode, "dataId");
  let dataId: number;
  if (dataIdNode) {
    dataId = unsigned(dataIdNode.getAttribute("val"), 0xffffffff);
  } else if (dataById.size === 1) {
    dataId = dataById.keys().next().value as number;
  } else {
    throw new Error("missing-chartex-data-id");
  }
  const dataNode = dataById.get(dataId);
  if (!dataNode) throw new Error("missing-chartex-data");

  return dataNode;
}

export function readSeries(
  input: ChartExInput,
  seriesNode: XmlElement,
  allowCategories: boolean,
): SeriesData {
  const dataNode = resolveSeriesData(input, seriesNode);
  let categories: ChartCache<string> | undefined;
  let values: ChartCache<number> | undefined;
  for (const dimension of children(dataNode)) {
    if (dimension.localName !== "strDim" && dimension.localName !== "numDim") {
      continue;
    }
    const type = dimension.getAttribute("type");
    if (!type) throw new Error("missing-chartex-dimension-type");
    if (dimension.localName === "strDim") {
      if (!allowCategories) {
        throw new Error("unsupported-chartex-histogram-categories");
      }
      if (type !== "cat") {
        throw new Error("unsupported-chartex-data-dimension");
      }
      if (categories) throw new Error("duplicate-chartex-category-dimension");
      categories = dimensionCache(dimension, stringValue);
    } else {
      if (type !== "val") {
        throw new Error("unsupported-chartex-data-dimension");
      }
      if (values) throw new Error("duplicate-chartex-value-dimension");
      values = dimensionCache(dimension, numeric, { numericFormat: true });
    }
  }
  if (!values) throw new Error("missing-series-values");

  return { seriesNode, values, categories };
}

export function readSingleSeriesAxes(
  input: ChartExInput,
  seriesNode: XmlElement,
): SeriesAxes {
  const axes = readAxes(input.plot);
  const seriesAxisIds = readSeriesAxisIds(seriesNode, axes.axisIds);
  if (axes.valueAxes.length > 1)
    throw new Error("ambiguous-chartex-value-axis");
  return {
    ...axes,
    axisIds: seriesAxisIds.length ? seriesAxisIds : axes.axisIds,
    valueAxis: axes.valueAxes[0],
  };
}

export function projectSeries(
  input: ChartExInput,
  data: SeriesData,
  axes: SeriesAxes,
  layout: Pick<
    NativeChartModel,
    "kind" | "histogram" | "waterfall" | "pareto" | "secondaryAxis"
  >,
): NativeChartParseResult {
  const { seriesNode, categories, values } = data;
  const cacheFormat =
    layout.pareto?.source !== "bins" && values.formatCode !== "General"
      ? values.formatCode
      : undefined;
  const presentation = readPresentation(
    input,
    axes.categoryAxis,
    axes.valueAxis,
    cacheFormat,
  );
  const seriesNameNode = child(seriesNode, "tx");
  const seriesName = textOf(seriesNameNode);
  const seriesColor = colorOverride(child(seriesNode, "spPr"));
  const dataLabels = dataLabelsModel(seriesNode);
  const series: ChartSeriesModel = {
    index: 0,
    order: 0,
    ...(seriesName ? { name: seriesName } : {}),
    ...(categories ? { categories } : {}),
    values,
    ...(seriesColor ? { seriesColor } : {}),
  };

  return {
    kind: "projected",
    chart: {
      ...layout,
      ...presentation,
      axisIds: axes.axisIds,
      series: [series],
      ...(dataLabels ? { dataLabels } : {}),
    },
  };
}
