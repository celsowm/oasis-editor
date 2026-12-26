import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
  isValidValueAxisScale,
  type BoxWhiskerSeriesSettings,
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

const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAX_XML_LENGTH = 4_000_000;
const MAX_FORMAT_CODE = 128;
const NUMERIC_VALUE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function children(parent: XmlElement, name?: string): XmlElement[] {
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

function child(parent: XmlElement, name: string): XmlElement | undefined {
  return children(parent, name)[0];
}

function unsigned(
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

function booleanAttr(
  element: XmlElement | undefined,
  name: string,
): boolean | undefined {
  const raw = element?.getAttribute(name);
  if (raw == null || raw.trim() === "") return undefined;
  if (/^(?:1|true)$/i.test(raw.trim())) return true;
  if (/^(?:0|false)$/i.test(raw.trim())) return false;
  throw new Error("invalid-chartex-boolean");
}

function formatCode(element: XmlElement | undefined): string | undefined {
  const code = element?.getAttribute("formatCode")?.trim();
  return code && code.length <= MAX_FORMAT_CODE ? code : undefined;
}

function numeric(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed || !NUMERIC_VALUE.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function stringValue(text: string): string | null {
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

function assertAllowedAttributes(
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

function parseHistogramBinning(
  binning: XmlElement,
): NonNullable<NativeChartModel["histogram"]> {
  assertAllowedAttributes(
    binning,
    new Set(["intervalClosed", "underflow", "overflow"]),
  );
  let intervalClosed: "l" | "r" = "r";
  if (binning.hasAttribute("intervalClosed")) {
    const raw = binning.getAttribute("intervalClosed")?.trim();
    if (raw !== "l" && raw !== "r") {
      throw new Error("invalid-chartex-binning");
    }
    intervalClosed = raw;
  }
  const cutoff = (name: string): number | undefined => {
    if (!binning.hasAttribute(name)) return undefined;
    const raw = binning.getAttribute(name)?.trim();
    if (!raw) throw new Error("invalid-chartex-binning");
    if (raw.toLowerCase() === "auto") return undefined;
    if (!NUMERIC_VALUE.test(raw)) {
      throw new Error("invalid-chartex-binning");
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      throw new Error("invalid-chartex-binning");
    }
    return value;
  };
  const underflow = cutoff("underflow");
  const overflow = cutoff("overflow");
  for (const item of children(binning)) {
    if (item.localName !== "binSize" && item.localName !== "binCount") {
      throw new Error("unsupported-chartex-layout-properties");
    }
  }
  const sizes = children(binning, "binSize");
  const counts = children(binning, "binCount");
  if (
    sizes.length > 1 ||
    counts.length > 1 ||
    (sizes.length && counts.length)
  ) {
    throw new Error("invalid-chartex-binning");
  }
  let binSize: number | undefined;
  let binCount: number | undefined;
  if (sizes[0]) {
    assertAllowedAttributes(sizes[0], new Set(["val"]));
    const raw = sizes[0].getAttribute("val")?.trim();
    if (!raw || !NUMERIC_VALUE.test(raw)) {
      throw new Error("invalid-chartex-binning");
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("invalid-chartex-binning");
    }
    binSize = value;
  }
  if (counts[0]) {
    assertAllowedAttributes(counts[0], new Set(["val"]));
    const raw = counts[0].getAttribute("val")?.trim();
    if (!raw || !/^\d+$/.test(raw)) {
      throw new Error("invalid-chartex-binning");
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1 || value > 0xffffffff) {
      throw new Error("invalid-chartex-binning");
    }
    binCount = value;
  }
  return {
    intervalClosed,
    ...(underflow !== undefined ? { underflow } : {}),
    ...(overflow !== undefined ? { overflow } : {}),
    ...(binSize !== undefined ? { binSize } : {}),
    ...(binCount !== undefined ? { binCount } : {}),
  };
}

function textOf(node: XmlElement | undefined): string | undefined {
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
function lineColorOverride(spPr: XmlElement | undefined): string | undefined {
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
function parseSeriesShape(spPr: XmlElement | undefined): ParsedSeriesShape {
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

/** Per-series box-and-whisker settings from `cx:series/cx:layoutPr`. */
function parseBoxWhiskerLayout(
  layoutPr: XmlElement | undefined,
): BoxWhiskerSeriesSettings {
  const settings: BoxWhiskerSeriesSettings = {
    quartileMethod: "exclusive",
    meanLine: false,
    meanMarker: true,
    nonoutliers: false,
    outliers: true,
  };
  if (!layoutPr) return settings;
  assertAllowedAttributes(layoutPr, new Set());
  const elements = children(layoutPr);
  const visibilityNodes = children(layoutPr, "visibility");
  const statisticsNodes = children(layoutPr, "statistics");
  if (
    visibilityNodes.length > 1 ||
    statisticsNodes.length > 1 ||
    elements.some(
      (item) =>
        item.localName !== "visibility" && item.localName !== "statistics",
    )
  ) {
    throw new Error("unsupported-chartex-layout-properties");
  }
  const visibility = visibilityNodes[0];
  if (visibility) {
    assertAllowedAttributes(
      visibility,
      new Set(["meanLine", "meanMarker", "nonoutliers", "outliers"]),
    );
    if (children(visibility).length) {
      throw new Error("unsupported-chartex-layout-properties");
    }
    const meanLine = booleanAttr(visibility, "meanLine");
    const meanMarker = booleanAttr(visibility, "meanMarker");
    const nonoutliers = booleanAttr(visibility, "nonoutliers");
    const outliers = booleanAttr(visibility, "outliers");
    if (meanLine !== undefined) settings.meanLine = meanLine;
    if (meanMarker !== undefined) settings.meanMarker = meanMarker;
    if (nonoutliers !== undefined) settings.nonoutliers = nonoutliers;
    if (outliers !== undefined) settings.outliers = outliers;
  }
  const statistics = statisticsNodes[0];
  if (statistics) {
    assertAllowedAttributes(statistics, new Set(["quartileMethod"]));
    if (children(statistics).length) {
      throw new Error("unsupported-chartex-layout-properties");
    }
    const method = statistics.getAttribute("quartileMethod")?.trim();
    if (method) {
      if (method !== "exclusive" && method !== "inclusive") {
        throw new Error("invalid-chartex-quartile-method");
      }
      settings.quartileMethod = method;
    }
  }
  return settings;
}

function readBoxWhiskerDimensions(dataNode: XmlElement): {
  categories?: ChartCache<string>;
  values: ChartCache<number>;
} {
  let categories: ChartCache<string> | undefined;
  let values: ChartCache<number> | undefined;
  for (const dimension of children(dataNode)) {
    if (dimension.localName !== "strDim" && dimension.localName !== "numDim") {
      continue;
    }
    const type = dimension.getAttribute("type");
    if (!type) throw new Error("missing-chartex-dimension-type");
    if (dimension.localName === "strDim") {
      if (type !== "cat") throw new Error("unsupported-chartex-data-dimension");
      if (categories) throw new Error("duplicate-chartex-category-dimension");
      categories = dimensionCache(dimension, stringValue);
    } else {
      if (type !== "val") throw new Error("unsupported-chartex-data-dimension");
      if (values) throw new Error("duplicate-chartex-value-dimension");
      values = dimensionCache(dimension, numeric, { numericFormat: true });
    }
  }
  if (!values) throw new Error("missing-series-values");
  return { ...(categories ? { categories } : {}), values };
}

function dimensionCache<T>(
  dimension: XmlElement,
  convert: (text: string) => T | null,
  options: { numericFormat?: boolean } = {},
): ChartCache<T> {
  const levels = children(dimension, "lvl");
  if (levels.length === 0) throw new Error("missing-chartex-cache");
  if (levels.length !== 1)
    throw new Error("unsupported-chartex-multilevel-cache");
  const level = levels[0]!;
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

function cacheSpan<T>(cache: ChartCache<T> | undefined): number {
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

function dataLabelsModel(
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

interface BoxWhiskerParseInput {
  root: XmlElement;
  chart: XmlElement;
  plot: XmlElement;
  seriesNodes: XmlElement[];
  dataById: Map<number, XmlElement>;
  externalDataRelationshipId?: string;
}

/** Parse a box-and-whisker chartEx chart; all series share the boxWhisker layout. */
function parseBoxWhiskerChart(
  input: BoxWhiskerParseInput,
): NativeChartParseResult {
  try {
    const {
      root,
      chart,
      plot,
      seriesNodes,
      dataById,
      externalDataRelationshipId,
    } = input;
    const axes = children(plot, "axis");
    const axisIds: string[] = [];
    const valueAxes: XmlElement[] = [];
    let categoryAxis: XmlElement | undefined;
    for (const axis of axes) {
      const id = unsigned(axis.getAttribute("id"), 0xffffffff);
      const idText = String(id);
      if (axisIds.includes(idText)) {
        return { kind: "opaque", reason: "duplicate-chartex-axis-id" };
      }
      axisIds.push(idText);
      const hasCategoryScaling = Boolean(child(axis, "catScaling"));
      const hasValueScaling = Boolean(child(axis, "valScaling"));
      if (hasCategoryScaling === hasValueScaling) {
        return { kind: "opaque", reason: "unsupported-chartex-axis-scaling" };
      }
      if (hasCategoryScaling) {
        if (categoryAxis) {
          return {
            kind: "opaque",
            reason: "ambiguous-chartex-category-axis",
          };
        }
        categoryAxis = axis;
      } else {
        valueAxes.push(axis);
      }
    }
    if (valueAxes.length > 1) {
      return { kind: "opaque", reason: "ambiguous-chartex-value-axis" };
    }
    const valueAxis = valueAxes[0];

    let firstSeriesAxisIds: string[] = [];
    let firstCacheFormat: string | undefined;
    const series: ChartSeriesModel[] = [];
    for (const [position, node] of seriesNodes.entries()) {
      if (node.getAttribute("layoutId") !== "boxWhisker") {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-multiple-series",
        };
      }
      if (booleanAttr(node, "hidden") === true) {
        return { kind: "opaque", reason: "unsupported-chartex-hidden-series" };
      }
      if (
        children(node, "valueColors").length ||
        children(node, "valueColorPositions").length ||
        children(node, "dataPt").length
      ) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-series-styling",
        };
      }
      let formatIndex = position;
      const rawFormat = node.getAttribute("formatIdx");
      if (rawFormat !== null) {
        const raw = rawFormat.trim();
        if (!/^\d+$/.test(raw)) {
          return { kind: "opaque", reason: "invalid-chartex-format-index" };
        }
        const value = Number(raw);
        if (!Number.isSafeInteger(value) || value > 999) {
          return { kind: "opaque", reason: "invalid-chartex-format-index" };
        }
        formatIndex = value;
      }
      const axisIdsForSeries: string[] = [];
      for (const axisIdNode of children(node, "axisId")) {
        const text = (axisIdNode.textContent ?? "").trim();
        const raw = text || axisIdNode.getAttribute("val") || null;
        const id = String(unsigned(raw, 0xffffffff));
        if (!axisIds.includes(id)) {
          return { kind: "opaque", reason: "unknown-chartex-axis-id" };
        }
        axisIdsForSeries.push(id);
      }
      if (position === 0) firstSeriesAxisIds = axisIdsForSeries;

      const dataIdNode = child(node, "dataId");
      let dataId: number;
      if (dataIdNode) {
        dataId = unsigned(dataIdNode.getAttribute("val"), 0xffffffff);
      } else if (dataById.size === 1) {
        dataId = dataById.keys().next().value as number;
      } else {
        return { kind: "opaque", reason: "missing-chartex-data-id" };
      }
      const dataNode = dataById.get(dataId);
      if (!dataNode) {
        return { kind: "opaque", reason: "missing-chartex-data" };
      }
      const dimensions = readBoxWhiskerDimensions(dataNode);
      const cacheFormat =
        dimensions.values.formatCode &&
        dimensions.values.formatCode !== "General"
          ? dimensions.values.formatCode
          : undefined;
      if (!firstCacheFormat && cacheFormat) firstCacheFormat = cacheFormat;
      const name = textOf(child(node, "tx"));
      const shape = parseSeriesShape(child(node, "spPr"));
      const settings = parseBoxWhiskerLayout(child(node, "layoutPr"));
      const dataLabels = dataLabelsModel(node, true);
      series.push({
        index: position,
        order: position,
        ...(name ? { name } : {}),
        ...(dimensions.categories ? { categories: dimensions.categories } : {}),
        values: dimensions.values,
        ...(shape.fillColor ? { seriesColor: shape.fillColor } : {}),
        ...(shape.fillNone ? { seriesFillNone: true } : {}),
        ...(shape.lineColor ? { seriesLineColor: shape.lineColor } : {}),
        ...(shape.lineNone ? { seriesLineNone: true } : {}),
        ...(shape.lineWidthPt !== undefined
          ? { seriesLineWidthPt: shape.lineWidthPt }
          : {}),
        formatIndex,
        boxWhisker: settings,
        ...(dataLabels ? { dataLabels } : {}),
      });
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

    let valueAxisScale: NativeChartValueAxisScale | undefined;
    let numberFormat: string | undefined;
    let gridlines: boolean | undefined;
    if (valueAxis) {
      const scaling = child(valueAxis, "valScaling")!;
      const parsedScale: NativeChartValueAxisScale = {};
      const scaleMin = numericAttr(scaling, "min");
      const scaleMax = numericAttr(scaling, "max");
      const scaleUnit = numericAttr(scaling, "majorUnit");
      if (scaleMin !== undefined) parsedScale.min = scaleMin;
      if (scaleMax !== undefined) parsedScale.max = scaleMax;
      if (scaleUnit !== undefined) parsedScale.majorUnit = scaleUnit;
      if (
        Object.keys(parsedScale).length &&
        isValidValueAxisScale(parsedScale)
      ) {
        valueAxisScale = parsedScale;
      }
      const axisFormat = formatCode(child(valueAxis, "numFmt"));
      numberFormat = axisFormat ?? firstCacheFormat;
      if (child(valueAxis, "majorGridlines")) gridlines = true;
    }
    if (!numberFormat) numberFormat = firstCacheFormat;

    const legendNode = child(chart, "legend");
    let legendPosition: string | undefined;
    if (legendNode) {
      const pos = legendNode.getAttribute("pos") || "r";
      if (!["l", "t", "r", "b"].includes(pos)) {
        return { kind: "opaque", reason: "unsupported-legend-position" };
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
        ...(gridlines !== undefined
          ? { gridlines: { visible: gridlines } }
          : {}),
      };
    }

    const model: NativeChartModel = {
      kind: "boxWhiskerChart",
      ...(title ? { title } : {}),
      ...(legendPosition ? { legendPosition } : {}),
      ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
      ...(numberFormat ? { numberFormat } : {}),
      ...(Object.keys(style).length ? { style } : {}),
      ...(valueAxisScale ? { valueAxisScale } : {}),
      ...(categoryGapWidth !== undefined
        ? { boxWhisker: { gapWidth: categoryGapWidth } }
        : {}),
      axisIds: firstSeriesAxisIds.length ? firstSeriesAxisIds : axisIds,
      series,
    };
    return { kind: "projected", chart: model };
  } catch (error) {
    return {
      kind: "opaque",
      reason: error instanceof Error ? error.message : "invalid-chartex",
    };
  }
}

/**
 * OX-021 W: bounded, read-only projection of a chartEx part. Only the
 * waterfall layout is projected; every other modern extension stays opaque.
 */
export function parseNativeChartEx(xml: string): NativeChartParseResult {
  try {
    if (xml.length > MAX_XML_LENGTH || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
      return { kind: "opaque", reason: "unsafe-or-oversized-xml" };
    }
    const document = new DOMParser().parseFromString(xml, "application/xml");
    const root = document.documentElement as unknown as XmlElement | null;
    if (!root || root.namespaceURI !== CX || root.localName !== "chartSpace") {
      return { kind: "opaque", reason: "not-chartex-space" };
    }
    if (children(root, "dashboard").length) {
      return { kind: "opaque", reason: "unsupported-chartex-dashboard" };
    }
    const chartDataNodes = children(root, "chartData");
    const chartNodes = children(root, "chart");
    if (chartDataNodes.length !== 1 || chartNodes.length !== 1) {
      return { kind: "opaque", reason: "missing-or-duplicate-chartex-section" };
    }
    const chartData = chartDataNodes[0]!;
    const chart = chartNodes[0]!;
    const rootChildren = children(root);
    if (rootChildren.indexOf(chartData) > rootChildren.indexOf(chart)) {
      return { kind: "opaque", reason: "invalid-chartex-section-order" };
    }

    if (children(root, "externalData").length) {
      return {
        kind: "opaque",
        reason: "invalid-chartex-external-data-placement",
      };
    }
    const externalDataNodes = children(chartData, "externalData");
    if (externalDataNodes.length > 1) {
      return { kind: "opaque", reason: "duplicate-external-data" };
    }
    const externalData = externalDataNodes[0];
    let externalDataRelationshipId: string | undefined;
    if (externalData) {
      externalDataRelationshipId =
        externalData.getAttributeNS(R, "id") || undefined;
      if (!externalDataRelationshipId) {
        return { kind: "opaque", reason: "missing-external-data-id" };
      }
    }
    const dataNodes = children(chartData, "data");
    if (dataNodes.length === 0)
      return { kind: "opaque", reason: "missing-chartex-data" };
    const dataById = new Map<number, XmlElement>();
    for (const node of dataNodes) {
      const id = unsigned(node.getAttribute("id"), 0xffffffff);
      if (dataById.has(id))
        return { kind: "opaque", reason: "duplicate-chartex-data-id" };
      dataById.set(id, node);
    }

    const plots = children(chart, "plotArea");
    if (plots.length !== 1)
      return { kind: "opaque", reason: "missing-or-duplicate-plot-area" };
    const plot = plots[0]!;
    const regions = children(plot, "plotAreaRegion");
    if (regions.length !== 1) {
      return {
        kind: "opaque",
        reason: "missing-or-duplicate-plot-area-region",
      };
    }
    if (child(regions[0]!, "plotSurface")) {
      return { kind: "opaque", reason: "unsupported-chartex-plot-surface" };
    }
    const seriesNodes = children(regions[0]!, "series");
    if (seriesNodes.length === 0)
      return { kind: "opaque", reason: "missing-chartex-series" };
    const boxWhiskerCount = seriesNodes.filter(
      (node) => node.getAttribute("layoutId") === "boxWhisker",
    ).length;
    if (boxWhiskerCount > 0) {
      if (boxWhiskerCount !== seriesNodes.length) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-multiple-series",
        };
      }
      if (seriesNodes.length > NATIVE_CHART_MAX_SERIES) {
        return { kind: "opaque", reason: "invalid-series-count" };
      }
      return parseBoxWhiskerChart({
        root,
        chart,
        plot,
        seriesNodes,
        dataById,
        ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
      });
    }
    const columnIndex = seriesNodes.findIndex(
      (node) => node.getAttribute("layoutId") === "clusteredColumn",
    );
    const paretoLines = seriesNodes.filter(
      (node) => node.getAttribute("layoutId") === "paretoLine",
    );
    const isParetoCandidate =
      seriesNodes.length === 2 &&
      columnIndex !== -1 &&
      paretoLines.length === 1;
    const seriesNode =
      columnIndex !== -1 ? seriesNodes[columnIndex]! : seriesNodes[0]!;
    const lineNode = isParetoCandidate ? paretoLines[0]! : undefined;
    const layoutId = seriesNode.getAttribute("layoutId");
    if (!layoutId) return { kind: "opaque", reason: "missing-chartex-layout" };
    if (seriesNodes.length !== 1 && !isParetoCandidate) {
      return { kind: "opaque", reason: "unsupported-chartex-multiple-series" };
    }
    if (
      layoutId !== "waterfall" &&
      layoutId !== "funnel" &&
      layoutId !== "clusteredColumn"
    ) {
      return { kind: "opaque", reason: "unsupported-chartex-layout" };
    }
    const isFunnel = layoutId === "funnel";
    const isClusteredColumn = layoutId === "clusteredColumn";
    if (booleanAttr(seriesNode, "hidden") === true) {
      return { kind: "opaque", reason: "unsupported-chartex-hidden-series" };
    } else if (
      children(seriesNode, "valueColors").length ||
      children(seriesNode, "valueColorPositions").length ||
      children(seriesNode, "dataPt").length
    ) {
      return {
        kind: "opaque",
        reason: "unsupported-chartex-series-styling",
      };
    }
    if (isParetoCandidate && lineNode) {
      if (booleanAttr(lineNode, "hidden") === true) {
        return { kind: "opaque", reason: "unsupported-chartex-hidden-series" };
      }
      if (
        children(lineNode, "valueColors").length ||
        children(lineNode, "valueColorPositions").length ||
        children(lineNode, "dataPt").length
      ) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-series-styling",
        };
      }
      if (lineNode.hasAttribute("ownerIdx")) {
        const ownerRaw = lineNode.getAttribute("ownerIdx")?.trim() ?? "";
        const owner = /^\d+$/.test(ownerRaw) ? Number(ownerRaw) : Number.NaN;
        if (!Number.isSafeInteger(owner) || owner !== columnIndex) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-pareto-owner",
          };
        }
      }
      if (
        children(lineNode).some(
          (item) => item.localName !== "spPr" && item.localName !== "axisId",
        )
      ) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-pareto-line-series",
        };
      }
    }

    const layoutPr = child(seriesNode, "layoutPr");
    let histogramBinning:
      NonNullable<NativeChartModel["histogram"]> | undefined;
    let isPareto = false;
    let paretoLayout: "aggregation" | "binning" | undefined;
    if (isClusteredColumn) {
      const binnings = layoutPr ? children(layoutPr, "binning") : [];
      const aggregations = layoutPr ? children(layoutPr, "aggregation") : [];
      if (
        binnings.length > 1 ||
        aggregations.length > 1 ||
        (binnings.length && aggregations.length)
      ) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-layout-properties",
        };
      }
      if (binnings.length) {
        if (layoutPr && children(layoutPr).length !== 1) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-layout-properties",
          };
        }
        if (isParetoCandidate && layoutPr) {
          assertAllowedAttributes(layoutPr, new Set());
        }
        histogramBinning = parseHistogramBinning(binnings[0]!);
        if (isParetoCandidate) {
          isPareto = true;
          paretoLayout = "binning";
        }
      } else if (aggregations.length) {
        if (!isParetoCandidate) {
          return { kind: "opaque", reason: "unsupported-chartex-layout" };
        }
        if (layoutPr && children(layoutPr).length !== 1) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-layout-properties",
          };
        }
        if (layoutPr) assertAllowedAttributes(layoutPr, new Set());
        assertAllowedAttributes(aggregations[0]!, new Set());
        if (children(aggregations[0]!).length) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-layout-properties",
          };
        }
        isPareto = true;
        paretoLayout = "aggregation";
      } else if (isParetoCandidate) {
        // A Pareto with no cx:aggregation/cx:binning aggregates categories
        // when categories exist, or falls back to automatic binning.
        if (layoutPr) {
          assertAllowedAttributes(layoutPr, new Set());
          if (children(layoutPr).length) {
            return {
              kind: "opaque",
              reason: "unsupported-chartex-layout-properties",
            };
          }
        }
        isPareto = true;
      } else {
        return { kind: "opaque", reason: "unsupported-chartex-layout" };
      }
    }
    const isHistogram = !isPareto && histogramBinning !== undefined;

    const dataIdNode = child(seriesNode, "dataId");
    let dataId: number;
    if (dataIdNode) {
      dataId = unsigned(dataIdNode.getAttribute("val"), 0xffffffff);
    } else if (dataById.size === 1) {
      dataId = dataById.keys().next().value as number;
    } else {
      return { kind: "opaque", reason: "missing-chartex-data-id" };
    }
    const dataNode = dataById.get(dataId);
    if (!dataNode) return { kind: "opaque", reason: "missing-chartex-data" };

    let categories: ChartCache<string> | undefined;
    let values: ChartCache<number> | undefined;
    for (const dimension of children(dataNode)) {
      if (
        dimension.localName !== "strDim" &&
        dimension.localName !== "numDim"
      ) {
        continue;
      }
      const type = dimension.getAttribute("type");
      if (!type)
        return { kind: "opaque", reason: "missing-chartex-dimension-type" };
      if (dimension.localName === "strDim") {
        if (isHistogram) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-histogram-categories",
          };
        }
        if (type !== "cat") {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-data-dimension",
          };
        }
        if (categories)
          return {
            kind: "opaque",
            reason: "duplicate-chartex-category-dimension",
          };
        categories = dimensionCache(dimension, stringValue);
      } else {
        if (type !== "val") {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-data-dimension",
          };
        }
        if (values)
          return {
            kind: "opaque",
            reason: "duplicate-chartex-value-dimension",
          };
        values = dimensionCache(dimension, numeric, { numericFormat: true });
      }
    }
    if (!values) return { kind: "opaque", reason: "missing-series-values" };
    let paretoSource: "categories" | "bins" | undefined;
    if (isPareto) {
      if (paretoLayout === "aggregation") {
        if (!categories) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-pareto-categories",
          };
        }
        paretoSource = "categories";
      } else if (paretoLayout === "binning") {
        paretoSource = "bins";
      } else if (categories) {
        paretoSource = "categories";
      } else {
        paretoSource = "bins";
        histogramBinning = { intervalClosed: "r" };
      }
    }
    const pointCount = Math.max(cacheSpan(values), cacheSpan(categories));

    if (!isHistogram && !isPareto && layoutPr) {
      if (isFunnel) {
        if (children(layoutPr).length) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-layout-properties",
          };
        }
      } else {
        if (
          children(layoutPr).some(
            (item) =>
              item.localName !== "subtotals" && item.localName !== "visibility",
          )
        ) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-layout-properties",
          };
        }
        const layoutVisibility = child(layoutPr, "visibility");
        if (
          layoutVisibility &&
          booleanAttr(layoutVisibility, "connectorLines") === true
        ) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-connector-lines",
          };
        }
      }
    }
    const subtotalsNode =
      !isFunnel && !isHistogram && !isPareto && layoutPr
        ? child(layoutPr, "subtotals")
        : undefined;
    const subtotalSet = new Set<number>();
    if (subtotalsNode) {
      for (const entry of children(subtotalsNode, "idx")) {
        const index = unsigned(
          entry.getAttribute("val"),
          NATIVE_CHART_MAX_POINTS - 1,
        );
        if (subtotalSet.has(index)) {
          return { kind: "opaque", reason: "duplicate-chartex-subtotal-index" };
        }
        if (index >= pointCount) {
          return { kind: "opaque", reason: "invalid-chartex-subtotal-index" };
        }
        subtotalSet.add(index);
      }
    }
    const subtotals = [...subtotalSet].sort((a, b) => a - b);

    const axes = children(plot, "axis");
    const axisIds: string[] = [];
    const valueAxes: XmlElement[] = [];
    let categoryAxis: XmlElement | undefined;
    for (const axis of axes) {
      const id = unsigned(axis.getAttribute("id"), 0xffffffff);
      const idText = String(id);
      if (axisIds.includes(idText))
        return { kind: "opaque", reason: "duplicate-chartex-axis-id" };
      axisIds.push(idText);
      const hasCategoryScaling = Boolean(child(axis, "catScaling"));
      const hasValueScaling = Boolean(child(axis, "valScaling"));
      if (hasCategoryScaling === hasValueScaling) {
        return { kind: "opaque", reason: "unsupported-chartex-axis-scaling" };
      }
      if (hasCategoryScaling) {
        if (categoryAxis)
          return { kind: "opaque", reason: "ambiguous-chartex-category-axis" };
        categoryAxis = axis;
      } else {
        valueAxes.push(axis);
      }
    }
    const seriesAxisIds: string[] = [];
    for (const axisIdNode of children(seriesNode, "axisId")) {
      const text = (axisIdNode.textContent ?? "").trim();
      const raw = text || axisIdNode.getAttribute("val") || null;
      const id = String(unsigned(raw, 0xffffffff));
      if (!axisIds.includes(id)) {
        return { kind: "opaque", reason: "unknown-chartex-axis-id" };
      }
      seriesAxisIds.push(id);
    }
    const lineAxisIds: string[] = [];
    if (isPareto && lineNode) {
      for (const axisIdNode of children(lineNode, "axisId")) {
        const text = (axisIdNode.textContent ?? "").trim();
        const raw = text || axisIdNode.getAttribute("val") || null;
        const id = String(unsigned(raw, 0xffffffff));
        if (!axisIds.includes(id)) {
          return { kind: "opaque", reason: "unknown-chartex-axis-id" };
        }
        lineAxisIds.push(id);
      }
    }
    let valueAxis: XmlElement | undefined;
    let secondaryValueAxis: XmlElement | undefined;
    if (isPareto) {
      if (!categoryAxis || valueAxes.length !== 2) {
        return { kind: "opaque", reason: "unsupported-chartex-pareto-axes" };
      }
      if (lineAxisIds.length === 0) {
        secondaryValueAxis = valueAxes[1]!;
      } else {
        const lineValueAxes = valueAxes.filter((axis) =>
          lineAxisIds.includes(
            String(unsigned(axis.getAttribute("id"), 0xffffffff)),
          ),
        );
        if (lineValueAxes.length !== 1) {
          return {
            kind: "opaque",
            reason: "unsupported-chartex-pareto-line-axis",
          };
        }
        secondaryValueAxis = lineValueAxes[0]!;
      }
      valueAxis = valueAxes.find((axis) => axis !== secondaryValueAxis);
      const unitsNode = child(secondaryValueAxis, "units");
      if (
        unitsNode &&
        unitsNode.getAttribute("unit")?.trim() !== "percentage"
      ) {
        return {
          kind: "opaque",
          reason: "unsupported-chartex-pareto-axis",
        };
      }
    } else {
      if (valueAxes.length > 1) {
        return { kind: "opaque", reason: "ambiguous-chartex-value-axis" };
      }
      valueAxis = valueAxes[0];
    }
    if (isHistogram && (!categoryAxis || !valueAxis)) {
      return {
        kind: "opaque",
        reason: "unsupported-chartex-histogram-axes",
      };
    }
    if (isFunnel && valueAxis) {
      return {
        kind: "opaque",
        reason: "unsupported-chartex-funnel-value-axis",
      };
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
    const modelAxisIds = isPareto
      ? axisIds
      : seriesAxisIds.length
        ? seriesAxisIds
        : axisIds;

    let valueAxisScale: NativeChartValueAxisScale | undefined;
    let secondaryAxis: NativeChartModel["secondaryAxis"];
    let numberFormat: string | undefined;
    let gridlines: boolean | undefined;
    const keepSeriesNumberFormat = !(isPareto && paretoSource === "bins");
    const cacheFormat =
      keepSeriesNumberFormat &&
      values.formatCode &&
      values.formatCode !== "General"
        ? values.formatCode
        : undefined;
    if (valueAxis) {
      const scaling = child(valueAxis, "valScaling")!;
      const parsedScale: NativeChartValueAxisScale = {};
      const scaleMin = numericAttr(scaling, "min");
      const scaleMax = numericAttr(scaling, "max");
      const scaleUnit = numericAttr(scaling, "majorUnit");
      if (scaleMin !== undefined) parsedScale.min = scaleMin;
      if (scaleMax !== undefined) parsedScale.max = scaleMax;
      if (scaleUnit !== undefined) parsedScale.majorUnit = scaleUnit;
      if (
        Object.keys(parsedScale).length &&
        isValidValueAxisScale(parsedScale)
      ) {
        valueAxisScale = parsedScale;
      }
      const axisFormat = formatCode(child(valueAxis, "numFmt"));
      numberFormat = axisFormat ?? cacheFormat;
      if (child(valueAxis, "majorGridlines")) gridlines = true;
    }
    if (isPareto && secondaryValueAxis) {
      const scaling = child(secondaryValueAxis, "valScaling")!;
      const parsedScale: NativeChartValueAxisScale = {};
      const scaleMin = numericAttr(scaling, "min");
      const scaleMax = numericAttr(scaling, "max");
      const scaleUnit = numericAttr(scaling, "majorUnit");
      if (scaleMin !== undefined) parsedScale.min = scaleMin;
      if (scaleMax !== undefined) parsedScale.max = scaleMax;
      if (scaleUnit !== undefined) parsedScale.majorUnit = scaleUnit;
      const axisFormat =
        formatCode(child(secondaryValueAxis, "numFmt")) ?? "0%";
      const hidden = booleanAttr(secondaryValueAxis, "hidden");
      const hasTickLabels = Boolean(child(secondaryValueAxis, "tickLabels"));
      secondaryAxis = {
        ...(Object.keys(parsedScale).length &&
        isValidValueAxisScale(parsedScale)
          ? { scale: parsedScale }
          : {}),
        numberFormat: axisFormat,
        ...(hidden === true || !hasTickLabels ? { visible: false } : {}),
      };
    }
    if (!numberFormat && keepSeriesNumberFormat) numberFormat = cacheFormat;

    const legendNode = child(chart, "legend");
    let legendPosition: string | undefined;
    if (legendNode) {
      const pos = legendNode.getAttribute("pos") || "r";
      if (!["l", "t", "r", "b"].includes(pos)) {
        return { kind: "opaque", reason: "unsupported-legend-position" };
      }
      legendPosition = pos;
    }

    const titleNode = child(chart, "title");
    const title = titleNode ? textOf(child(titleNode, "tx")) : undefined;
    const seriesNameNode = child(seriesNode, "tx");
    const seriesName = textOf(seriesNameNode);
    const seriesColor = colorOverride(child(seriesNode, "spPr"));
    const lineColor =
      isPareto && lineNode
        ? lineColorOverride(child(lineNode, "spPr"))
        : undefined;
    const dataLabels = dataLabelsModel(seriesNode);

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
        ...(gridlines !== undefined
          ? { gridlines: { visible: gridlines } }
          : {}),
      };
    }

    const series: ChartSeriesModel = {
      index: 0,
      order: 0,
      ...(seriesName ? { name: seriesName } : {}),
      ...(categories ? { categories } : {}),
      values,
      ...(seriesColor ? { seriesColor } : {}),
    };

    const kind = isPareto
      ? "paretoChart"
      : isHistogram
        ? "histogramChart"
        : isFunnel
          ? "funnelChart"
          : "waterfallChart";
    const pareto: NativeChartModel["pareto"] = isPareto
      ? {
          source: paretoSource!,
          ...(lineColor ? { lineColor } : {}),
          ...(categoryGapWidth !== undefined
            ? { gapWidth: categoryGapWidth }
            : {}),
        }
      : undefined;
    const model: NativeChartModel = {
      kind,
      ...(title ? { title } : {}),
      ...(legendPosition ? { legendPosition } : {}),
      ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
      ...(numberFormat ? { numberFormat } : {}),
      ...(dataLabels ? { dataLabels } : {}),
      ...(Object.keys(style).length ? { style } : {}),
      ...(valueAxisScale ? { valueAxisScale } : {}),
      ...(secondaryAxis ? { secondaryAxis } : {}),
      axisIds: modelAxisIds,
      series: [series],
      ...(pareto ? { pareto } : {}),
      ...(isPareto
        ? paretoSource === "bins"
          ? { histogram: histogramBinning ?? { intervalClosed: "r" } }
          : {}
        : isHistogram
          ? { histogram: histogramBinning! }
          : isFunnel
            ? {}
            : { waterfall: { subtotals } }),
    };
    return { kind: "projected", chart: model };
  } catch (error) {
    return {
      kind: "opaque",
      reason: error instanceof Error ? error.message : "invalid-chartex",
    };
  }
}
