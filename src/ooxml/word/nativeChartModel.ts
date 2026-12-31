import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Canonical axis ids for newly authored cartesian charts. */
export const DEFAULT_NATIVE_CHART_AXIS_IDS: readonly [string, string] = [
  "50000001",
  "50000002",
];

const NUMERIC_VALUE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const MAX_XML_LENGTH = 4_000_000;
export const NATIVE_CHART_MAX_POINTS = 10_000;
export const NATIVE_CHART_MAX_SERIES = 128;
const MAX_POINTS = NATIVE_CHART_MAX_POINTS;
const MAX_SERIES = NATIVE_CHART_MAX_SERIES;

export type ChartKind =
  | "barChart"
  | "lineChart"
  | "pieChart"
  | "doughnutChart"
  | "areaChart"
  | "radarChart"
  | "bubbleChart"
  | "stockChart"
  | "waterfallChart"
  | "funnelChart"
  | "histogramChart"
  | "paretoChart"
  | "boxWhiskerChart"
  | "treemapChart"
  | "sunburstChart"
  | "scatterChart";

export interface ChartPoint<T> {
  index: number;
  value: T | null;
}

/** Sparse indexed cache, never a positional zip of filtered values. */
export interface ChartCache<T> {
  count?: number;
  formula?: string;
  /** `c:formatCode` of a numeric cache (e.g. a date code for date axes). */
  formatCode?: string;
  points: ChartPoint<T>[];
}

export interface BoxWhiskerSeriesSettings {
  /** Quartile interpolation method (`cx:statistics@quartileMethod`). */
  quartileMethod: "exclusive" | "inclusive";
  /** Show a line joining the series means across categories. */
  meanLine: boolean;
  /** Show an x mark at each box mean. */
  meanMarker: boolean;
  /** Show inner points strictly between the whisker ends. */
  nonoutliers: boolean;
  /** Show points beyond the whisker fences. */
  outliers: boolean;
}

export interface ChartSeriesModel {
  /** Combo chart: this series draws as a line over the bar group. */
  plotAs?: "line";
  /** Combo line series plotted against the secondary value axis. */
  secondary?: true;
  index: number;
  order: number;
  name?: string;
  categories?: ChartCache<string>;
  xValues?: ChartCache<number>;
  /** Bubble sizes (c:bubbleSize); area scales with the value. */
  bubbleSizes?: ChartCache<number>;
  values: ChartCache<number>;
  /** Series number format code, used when the value axis has none. */
  formatCode?: string;
  /** Per-series colour override (#RRGGBB), from `c:spPr/c:solidFill/c:srgbClr`. */
  seriesColor?: string;
  /** Per-point fill colours from `c:dPt/c:spPr`. */
  pointColors?: Record<number, string>;
  /** Per-point outline colours from `c:dPt/c:spPr/a:ln`. */
  pointLineColors?: Record<number, string>;
  /** Explicit `a:noFill` suppresses the series fill (chartEx). */
  seriesFillNone?: boolean;
  /** Series outline colour override (#RRGGBB), from `cx:spPr/a:ln/a:solidFill`. */
  seriesLineColor?: string;
  /** Explicit `a:ln/a:noFill` suppresses the series outline and whiskers. */
  seriesLineNone?: boolean;
  /** Series outline width in points (`a:ln@w` EMUs converted to points). */
  seriesLineWidthPt?: number;
  /** Colour slot (`cx:series@formatIdx`), defaulting to series position. */
  formatIndex?: number;
  /** Per-series data labels (chartEx box and whisker). */
  dataLabels?: ChartDataLabelModel;
  /** Box-and-whisker statistics/visibility (`cx:layoutPr`, import-only). */
  boxWhisker?: BoxWhiskerSeriesSettings;
  /** Linear trendline (`c:trendline`), drawn by the shared layout. */
  trendline?: { kind: "linear" };
  /** Symmetric fixed-value Y error bars (`c:errBars`, `errValType=fixedVal`). */
  errorBars?: { kind: "fixedVal"; value: number };
}

export type ChartLabelPosition = "t" | "b" | "l" | "r" | "ctr";

export interface ChartDataLabelModel {
  showValue: boolean;
  position?: ChartLabelPosition;
  formatCode?: string;
}

/** Chart style/theme configuration for authored charts (OX-021 slice I). */
export interface NativeChartStyleConfig {
  /** Office chart style id (e.g. "202"). */
  chartStyle?: string;
  /** Resolve series colours from document theme accent slots. */
  useThemeColors?: boolean;
  /** Resolve text fonts from document theme major/minor fonts. */
  useThemeFonts?: boolean;
  /** Title visibility and text override. */
  title?: { visible?: boolean; text?: string };
  /** Legend visibility and position override. */
  legend?: { visible?: boolean; position?: string };
  /** Axis visibility and title overrides. */
  axes?: {
    category?: { visible?: boolean; title?: string };
    value?: { visible?: boolean; title?: string };
  };
  /** Chart-area fill (#RRGGBB), from `c:chartSpace/c:spPr/a:solidFill`. */
  areaFill?: string;
  /** Major gridline visibility. */
  gridlines?: { visible?: boolean };
  /** Per-series colour overrides (#RRGGBB), indexed by series position. */
  seriesColors?: string[];
}

/** Explicit value-axis scale; absent fields stay automatic. */
export interface NativeChartValueAxisScale {
  min?: number;
  max?: number;
  majorUnit?: number;
  /** Logarithmic base (2..1000); requires strictly positive data and bounds. */
  logBase?: number;
}

/** True when the scale is internally consistent and finite. */
export function isValidValueAxisScale(
  scale: NativeChartValueAxisScale,
): boolean {
  const { min, max, majorUnit, logBase } = scale;
  if (logBase !== undefined) {
    if (!Number.isFinite(logBase) || logBase < 2 || logBase > 1000)
      return false;
    if ((min !== undefined && min <= 0) || (max !== undefined && max <= 0))
      return false;
    if (majorUnit !== undefined) return false;
  }
  for (const v of [min, max, majorUnit, logBase]) {
    if (v !== undefined && !Number.isFinite(v)) return false;
  }
  if (min !== undefined && max !== undefined && min >= max) return false;
  if (majorUnit !== undefined) {
    if (majorUnit <= 0) return false;
    if (
      min !== undefined &&
      max !== undefined &&
      (max - min) / majorUnit > 1000
    )
      return false;
  }
  return true;
}

export interface NativeChartModel {
  kind: ChartKind;
  title?: string;
  direction?: "bar" | "col";
  grouping?: string;
  legendPosition?: string;
  externalDataRelationshipId?: string;
  axisIds: string[];
  series: ChartSeriesModel[];
  /** Value-axis or series number format code, e.g. `#,##0.00` or `0%`. */
  numberFormat?: string;
  /** Chart-type data-label settings; absent when labels are not requested. */
  dataLabels?: ChartDataLabelModel;
  /** Pie/doughnut first slice displacement in degrees (0..360). */
  firstSliceAngle?: number;
  /** Doughnut hole diameter as a percentage of the outer diameter (10..90). */
  holeSize?: number;
  /** Whether `c:varyColors` requests per-point colours. */
  varyColors?: boolean;
  /** Scatter series style: marker, line, lineMarker, smooth or smoothMarker. */
  scatterStyle?: string;
  /** Radar style: standard, marker or filled. */
  radarStyle?: string;
  /** Stock chart price layout and optional lines/bars. */
  stock?: {
    kind: "hlc" | "ohlc";
    hiLowLines: boolean;
    upDownBars: boolean;
  };
  /** Waterfall subtotal point indexes (chartEx, import-only). */
  waterfall?: { subtotals: number[] };
  /** Histogram/Pareto binning from `cx:layoutPr/cx:binning` (chartEx, import-only). */
  histogram?: {
    intervalClosed: "l" | "r";
    underflow?: number;
    overflow?: number;
    binSize?: number;
    binCount?: number;
  };
  /** Pareto columns and line style (chartEx, import-only). */
  pareto?: {
    /** Columns sum category values or bin raw numeric values. */
    source: "categories" | "bins";
    /** Line stroke colour (`cx:spPr/a:ln/a:solidFill/a:srgbClr`). */
    lineColor?: string;
    /** Category-axis gap width as a fraction of a column's width. */
    gapWidth?: number;
  };
  /** Box-and-whisker shared layout properties (chartEx, import-only). */
  boxWhisker?: {
    /** Category-axis gap width as a fraction of a box group's width. */
    gapWidth?: number;
  };
  /** ChartEx treemap. Categories are leaves, followed by parents from inner to outer. */
  treemap?: {
    parents: ChartCache<string>[];
    parentLabels: "none" | "banner" | "overlapping";
    showCategory: boolean;
  };
  /** ChartEx sunburst. Categories are leaves, followed by parents from inner to outer. */
  sunburst?: {
    parents: ChartCache<string>[];
    showCategory: boolean;
  };
  /** Style/theme-aware configuration (slice I). */
  style?: NativeChartStyleConfig;
  /** Explicit value-axis min/max/major unit (OX-021 V). */
  valueAxisScale?: NativeChartValueAxisScale;
  /** Category axis is a c:dateAx: points space by date value (OX-021 V). */
  dateAxis?: boolean;
  /** Secondary value axis of a combo chart (OX-021 V/W). */
  secondaryAxis?: {
    scale?: NativeChartValueAxisScale;
    numberFormat?: string;
    /** Explicitly hidden secondary axis (chartEx Pareto). */
    visible?: boolean;
  };
}

export type NativeChartParseResult =
  | { kind: "projected"; chart: NativeChartModel }
  | { kind: "opaque"; reason: string };

const CHART_EX_KINDS = new Set<string>([
  "waterfallChart",
  "funnelChart",
  "histogramChart",
  "paretoChart",
  "boxWhiskerChart",
  "treemapChart",
  "sunburstChart",
]);

export function isChartExKind(kind: ChartKind): boolean {
  return CHART_EX_KINDS.has(kind);
}

/** Families projected for display only; authoring never creates them. */
const IMPORT_ONLY_KINDS = new Set<string>([
  "radarChart",
  "bubbleChart",
  "stockChart",
  ...CHART_EX_KINDS,
]);

/** 3D and surface families are explicitly kept opaque, not mis-projected. */
const UNSUPPORTED_SURFACE_OR_3D_KINDS = new Set<string>([
  "surfaceChart",
  "surface3DChart",
  "bar3DChart",
  "line3DChart",
  "pie3DChart",
  "area3DChart",
]);

const SUPPORTED_KINDS = new Set<string>([
  "barChart",
  "lineChart",
  "pieChart",
  "doughnutChart",
  "areaChart",
  "scatterChart",
]);

export { SUPPORTED_KINDS };

const LABEL_POSITIONS = new Set<string>(["t", "b", "l", "r", "ctr"]);
const MAX_FORMAT_CODE = 128;

function truthyAttr(element: XmlElement | undefined): boolean {
  if (!element) return false;
  const value = element.getAttribute("val");
  return value == null || !/^(?:0|false)$/i.test(value.trim());
}

function formatCode(element: XmlElement | undefined): string | undefined {
  const code = element?.getAttribute("formatCode")?.trim();
  return code && code.length <= MAX_FORMAT_CODE ? code : undefined;
}

function dataLabelsModel(group: XmlElement): ChartDataLabelModel | undefined {
  const labels = child(group, "dLbls");
  if (!labels) return undefined;
  if (truthyAttr(child(labels, "delete"))) return undefined;
  const showValue = truthyAttr(child(labels, "showVal"));
  if (!showValue) return undefined;
  const position = attr(child(labels, "dLblPos"));
  const code = formatCode(child(labels, "numFmt"));
  return {
    showValue: true,
    ...(position && LABEL_POSITIONS.has(position)
      ? { position: position as ChartLabelPosition }
      : {}),
    ...(code ? { formatCode: code } : {}),
  };
}

function boundedInteger(
  element: XmlElement | undefined,
  min: number,
  max: number,
): number | undefined {
  const raw = attr(element);
  if (raw == null || !/^-?\d+$/.test(raw.trim())) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

function children(parent: XmlElement, name?: string): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) {
      const element = node as XmlElement;
      if (element.namespaceURI === C && (!name || element.localName === name)) {
        result.push(element);
      }
    }
  }
  return result;
}

function child(parent: XmlElement, name: string): XmlElement | undefined {
  return children(parent, name)[0];
}

function attr(element: XmlElement | undefined): string | undefined {
  return element?.getAttribute("val") ?? undefined;
}

function unsigned(value: string | null | undefined, limit: number): number {
  if (value == null || !/^\d+$/.test(value)) {
    throw new Error("invalid-index-or-count");
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n > limit) {
    throw new Error("index-or-count-limit");
  }
  return n;
}

function numeric(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Do not accept JavaScript-only literals (hex, Infinity, etc.).
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function cache<T>(
  parent: XmlElement,
  convert: (value: string) => T | null,
): ChartCache<T> {
  const nodes = children(parent);
  if (nodes.length !== 1) throw new Error("unsupported-cache-source");
  const source = nodes[0]!;
  const sourceName = source.localName;
  const isRef = sourceName === "strRef" || sourceName === "numRef";
  if (!isRef && sourceName !== "strLit" && sourceName !== "numLit") {
    throw new Error("unsupported-cache-source");
  }
  const data = isRef
    ? child(source, sourceName === "strRef" ? "strCache" : "numCache")
    : source;
  if (!data) throw new Error("missing-cache");
  const formula = isRef
    ? (child(source, "f")?.textContent ?? undefined)
    : undefined;
  const cacheFormatText = child(data, "formatCode")?.textContent?.trim();
  const cacheFormat =
    cacheFormatText && cacheFormatText.length <= MAX_FORMAT_CODE
      ? cacheFormatText
      : undefined;
  const countNode = child(data, "ptCount");
  const count = countNode ? unsigned(attr(countNode), MAX_POINTS) : undefined;
  const points: ChartPoint<T>[] = [];
  const seen = new Set<number>();
  const entries = children(data, "pt");
  if (entries.length > MAX_POINTS) throw new Error("point-limit");
  for (const entry of entries) {
    const index = unsigned(entry.getAttribute("idx"), MAX_POINTS - 1);
    if (seen.has(index) || (count !== undefined && index >= count)) {
      throw new Error("duplicate-or-out-of-range-point");
    }
    seen.add(index);
    const raw = child(entry, "v")?.textContent;
    points.push({ index, value: raw == null ? null : convert(raw) });
  }
  points.sort((a, b) => a.index - b.index);
  return {
    ...(count === undefined ? {} : { count }),
    ...(formula === undefined ? {} : { formula }),
    ...(cacheFormat === undefined ? {} : { formatCode: cacheFormat }),
    points,
  };
}

function numericAttr(element: XmlElement | undefined): number | undefined {
  const raw = attr(element)?.trim();
  return raw && NUMERIC_VALUE.test(raw) ? Number(raw) : undefined;
}

function drawingChild(
  parent: XmlElement | undefined,
  localName: string,
): XmlElement | undefined {
  if (!parent) return undefined;
  for (let index = 0; index < parent.childNodes.length; index += 1) {
    const node = parent.childNodes[index];
    if (
      node?.nodeType === 1 &&
      (node as XmlElement).namespaceURI === A &&
      (node as XmlElement).localName === localName
    ) {
      return node as XmlElement;
    }
  }
  return undefined;
}

interface ParsedSeriesStyle {
  color?: string;
  fillNone?: boolean;
  lineColor?: string;
  lineNone?: boolean;
  lineWidthPt?: number;
}

function parseSeriesStyle(spPr: XmlElement | undefined): ParsedSeriesStyle {
  if (!spPr) return {};
  const fillNone = Boolean(drawingChild(spPr, "noFill"));
  const color = colorOverride(spPr);
  const line = drawingChild(spPr, "ln");
  const lineNone = Boolean(drawingChild(line, "noFill"));
  const lineColor = colorOverride(line);
  const rawWidth = line?.getAttribute("w");
  const width =
    rawWidth && /^\d+$/.test(rawWidth) ? Number(rawWidth) / 12700 : undefined;
  return {
    ...(color ? { color } : {}),
    ...(fillNone ? { fillNone: true } : {}),
    ...(lineColor ? { lineColor } : {}),
    ...(lineNone ? { lineNone: true } : {}),
    ...(width !== undefined && width > 0 && width <= 1584
      ? { lineWidthPt: width }
      : {}),
  };
}

function parsePointStyleOverrides(element: XmlElement): {
  pointColors?: Record<number, string>;
  pointLineColors?: Record<number, string>;
} {
  const pointColors: Record<number, string> = {};
  const pointLineColors: Record<number, string> = {};
  for (const point of children(element, "dPt")) {
    const rawIndex = attr(child(point, "idx"));
    if (!rawIndex || !/^\d+$/.test(rawIndex.trim())) continue;
    const index = Number(rawIndex);
    if (!Number.isSafeInteger(index) || index < 0 || index >= MAX_POINTS)
      continue;
    const style = parseSeriesStyle(child(point, "spPr"));
    if (style.color) pointColors[index] = style.color;
    if (style.lineColor) pointLineColors[index] = style.lineColor;
  }
  return {
    ...(Object.keys(pointColors).length ? { pointColors } : {}),
    ...(Object.keys(pointLineColors).length ? { pointLineColors } : {}),
  };
}

function seriesModel(element: XmlElement, kind: ChartKind): ChartSeriesModel {
  const index = unsigned(attr(child(element, "idx")), 0xffffffff);
  const order = unsigned(attr(child(element, "order")), 0xffffffff);
  const tx = child(element, "tx");
  const directName = tx && child(tx, "v")?.textContent;
  const nameRef = tx && child(tx, "strRef");
  const nameCache = nameRef && child(nameRef, "strCache");
  const namePoint = nameCache && child(nameCache, "pt");
  const name = directName ?? (namePoint && child(namePoint, "v")?.textContent);
  const categories = child(element, "cat");
  const x = child(element, "xVal");
  const xy = kind === "scatterChart" || kind === "bubbleChart";
  const sizes =
    kind === "bubbleChart" ? child(element, "bubbleSize") : undefined;
  const values = child(element, xy ? "yVal" : "val");
  if (!values || (xy && !x)) {
    throw new Error("missing-series-values");
  }
  const seriesFormat = formatCode(child(element, "numFmt"));
  const seriesStyle = parseSeriesStyle(child(element, "spPr"));
  const pointStyles = parsePointStyleOverrides(element);
  const trendNode = child(element, "trendline");
  const trendType = trendNode && attr(child(trendNode, "trendlineType"));
  const errNode = children(element, "errBars").find(
    (n) => (attr(child(n, "errDir")) ?? "y") === "y",
  );
  const errValue = errNode && numericAttr(child(errNode, "val"));
  const errFixed =
    errNode &&
    attr(child(errNode, "errValType")) === "fixedVal" &&
    attr(child(errNode, "errBarType")) === "both" &&
    errValue !== undefined &&
    errValue > 0
      ? errValue
      : undefined;
  return {
    index,
    order,
    ...(name == null ? {} : { name }),
    ...(categories ? { categories: cache(categories, (value) => value) } : {}),
    ...(x ? { xValues: cache(x, numeric) } : {}),
    ...(sizes ? { bubbleSizes: cache(sizes, numeric) } : {}),
    values: cache(values, numeric),
    ...(seriesFormat ? { formatCode: seriesFormat } : {}),
    ...(seriesStyle.color ? { seriesColor: seriesStyle.color } : {}),
    ...(seriesStyle.fillNone ? { seriesFillNone: true } : {}),
    ...(seriesStyle.lineColor
      ? { seriesLineColor: seriesStyle.lineColor }
      : {}),
    ...(seriesStyle.lineNone ? { seriesLineNone: true } : {}),
    ...(seriesStyle.lineWidthPt !== undefined
      ? { seriesLineWidthPt: seriesStyle.lineWidthPt }
      : {}),
    ...pointStyles,
    ...(trendType === "linear"
      ? { trendline: { kind: "linear" as const } }
      : {}),
    ...(errFixed === undefined
      ? {}
      : { errorBars: { kind: "fixedVal" as const, value: errFixed } }),
  };
}

/** Read a solid sRGB fill from a `c:spPr` element. */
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

/** Read axis visibility (`c:delete`) and title from a value/category axis. */
function axisStyle(axis: XmlElement): {
  visible?: boolean;
  title?: string;
} {
  const deleteNode = child(axis, "delete");
  const visible = deleteNode ? !truthyAttr(deleteNode) : undefined;
  const titleNode = child(axis, "title");
  const title = titleNode
    ? Array.from(titleNode.getElementsByTagNameNS(A, "t"))
        .map((node) => node.textContent ?? "")
        .join("")
    : undefined;
  return {
    ...(visible === undefined ? {} : { visible }),
    ...(title ? { title } : {}),
  };
}

/** Read gridline visibility from a value axis (`c:majorGridlines`). */
function gridlinesVisible(axis: XmlElement): boolean | undefined {
  const gridlines = child(axis, "majorGridlines");
  if (!gridlines) return undefined;
  const deleteNode = child(gridlines, "delete");
  return deleteNode ? !truthyAttr(deleteNode) : true;
}

/**
 * A line group that may overlay a bar or area group: clustered, stacked or
 * percent-stacked columns or bars, or standard/stacked/percent-stacked areas,
 * line standard. Returns the line group, or undefined when the plot is not
 * that combination.
 */
export function comboLineGroup(
  plot: XmlElement,
  groups: XmlElement[],
): { line: XmlElement; secondaryValueAxis?: XmlElement } | undefined {
  if (groups.length !== 2) return undefined;
  const base = groups[0];
  const line = groups[1];
  if (
    !base ||
    !line ||
    line.localName !== "lineChart" ||
    (base.localName !== "barChart" && base.localName !== "areaChart")
  ) {
    return undefined;
  }
  const idList = (g: XmlElement): string[] =>
    children(g, "axId").map((axis) => String(unsigned(attr(axis), 0xffffffff)));
  const baseIds = idList(base);
  const lineIds = idList(line);
  if (baseIds.length !== 2 || lineIds.length !== 2) return undefined;
  let barDir: string | undefined;
  if (base.localName === "barChart") {
    barDir = attr(child(base, "barDir"));
    if (barDir !== undefined && barDir !== "bar" && barDir !== "col") {
      return undefined;
    }
    const barGrouping = attr(child(base, "grouping"));
    if (
      barGrouping &&
      barGrouping !== "clustered" &&
      barGrouping !== "stacked" &&
      barGrouping !== "percentStacked"
    ) {
      return undefined;
    }
  } else {
    const areaGrouping = attr(child(base, "grouping"));
    if (
      areaGrouping &&
      areaGrouping !== "standard" &&
      areaGrouping !== "stacked" &&
      areaGrouping !== "percentStacked"
    ) {
      return undefined;
    }
  }
  const lineGrouping = attr(child(line, "grouping"));
  if (lineGrouping && lineGrouping !== "standard") return undefined;
  if (baseIds.join(",") === lineIds.join(",")) return { line };
  // Secondary axes: the line's own category and value axes must exist and
  // not collide with the primary pair.
  if (lineIds.some((id) => baseIds.includes(id))) return undefined;
  const axisById = (tag: string, id: string): XmlElement | undefined =>
    children(plot, tag).find(
      (axis) => String(unsigned(attr(child(axis, "axId")), 0xffffffff)) === id,
    );
  const secondaryValueAxis = lineIds
    .map((id) => axisById("valAx", id))
    .find((axis): axis is XmlElement => Boolean(axis));
  const secondaryCategory = lineIds.some(
    (id) => axisById("catAx", id) || axisById("dateAx", id),
  );
  if (!secondaryValueAxis || !secondaryCategory) return undefined;
  return { line, secondaryValueAxis };
}

/**
 * OX-021 B core: bounded, namespace-aware cached chart projection.
 *
 * This is not an authoring model or workbook synchronizer yet. A projected
 * result remains source-backed; unsupported charts must retain their opaque
 * representation. No external relationship is dereferenced.
 */
export function parseNativeChart(xml: string): NativeChartParseResult {
  try {
    if (xml.length > MAX_XML_LENGTH || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
      return { kind: "opaque", reason: "unsafe-or-oversized-xml" };
    }
    const document = new DOMParser().parseFromString(xml, "application/xml");
    const root = document.documentElement as unknown as XmlElement | null;
    if (!root || root.namespaceURI !== C || root.localName !== "chartSpace") {
      return { kind: "opaque", reason: "not-chart-space" };
    }
    const chart = child(root, "chart");
    const plot = chart && child(chart, "plotArea");
    if (!chart || !plot) return { kind: "opaque", reason: "missing-plot" };

    // Reject combinations and unknown chart families instead of projecting
    // their series as though they shared the same chart type.
    const allGroups = children(plot).filter((element) =>
      /Chart$/.test(element.localName ?? ""),
    );
    if (
      allGroups.some((g) =>
        UNSUPPORTED_SURFACE_OR_3D_KINDS.has(g.localName ?? ""),
      )
    ) {
      return { kind: "opaque", reason: "unsupported-3d-or-surface-chart" };
    }
    // One supported family, or a bar/area + line combo sharing its axes
    // (OX-021 W). Anything else stays opaque.
    const combo = comboLineGroup(plot, allGroups);
    const comboLine = combo?.line;
    const groups = comboLine ? [allGroups[0]!] : allGroups;
    if (
      groups.length !== 1 ||
      !(
        SUPPORTED_KINDS.has(groups[0]!.localName ?? "") ||
        IMPORT_ONLY_KINDS.has(groups[0]!.localName ?? "")
      )
    ) {
      return {
        kind: "opaque",
        reason: "unsupported-chart-family-or-combination",
      };
    }
    const group = groups[0]!;
    const kind = group.localName as ChartKind;
    const nodes = children(group, "ser");
    const lineNodes = comboLine ? children(comboLine, "ser") : [];
    if (nodes.length === 0 || nodes.length + lineNodes.length > MAX_SERIES) {
      return { kind: "opaque", reason: "series-count-limit" };
    }
    if (
      kind === "stockChart" &&
      (nodes.length < 3 || nodes.length > 4 || lineNodes.length > 0)
    ) {
      return { kind: "opaque", reason: "stock-needs-three-or-four-series" };
    }
    const series = [
      ...nodes.map((node) => seriesModel(node, kind)),
      ...lineNodes.map((node): ChartSeriesModel => ({
        ...seriesModel(node, "lineChart"),
        plotAs: "line",
        ...(combo?.secondaryValueAxis ? { secondary: true as const } : {}),
      })),
    ];
    if (
      new Set(series.map((item) => item.index)).size !== series.length ||
      new Set(series.map((item) => item.order)).size !== series.length
    ) {
      return { kind: "opaque", reason: "duplicate-series-identity" };
    }
    series.sort((a, b) => a.order - b.order);
    const titleNode = child(chart, "title");
    const title = titleNode
      ? Array.from(titleNode.getElementsByTagNameNS(A, "t"))
          .map((node) => node.textContent ?? "")
          .join("")
      : undefined;
    const direction = attr(child(group, "barDir"));
    const grouping = attr(child(group, "grouping"));
    const legend = child(chart, "legend");
    const legendPosition = legend && attr(child(legend, "legendPos"));
    const externalDataRelationshipId = child(
      root,
      "externalData",
    )?.getAttributeNS(R, "id");
    const groupAxisIds = children(group, "axId").map((axis) =>
      String(unsigned(attr(axis), 0xffffffff)),
    );
    const matchingValueAxes =
      kind !== "pieChart" && kind !== "doughnutChart"
        ? children(plot, "valAx").filter((axis) =>
            groupAxisIds.includes(
              String(unsigned(attr(child(axis, "axId")), 0xffffffff)),
            ),
          )
        : [];
    // Scatter axes come in x-then-y order; value labels follow the y axis.
    const valueAxis =
      kind === "scatterChart" || kind === "bubbleChart"
        ? matchingValueAxes.at(-1)
        : matchingValueAxes[0];
    const numberFormat =
      formatCode(valueAxis && child(valueAxis, "numFmt")) ??
      series
        .map((item) => item.formatCode)
        .find((code): code is string => Boolean(code));
    const dataLabels = dataLabelsModel(group);
    const firstSliceAngle =
      kind === "pieChart" || kind === "doughnutChart"
        ? boundedInteger(child(group, "firstSliceAng"), 0, 360)
        : undefined;
    const holeSize =
      kind === "doughnutChart"
        ? boundedInteger(child(group, "holeSize"), 10, 90)
        : undefined;
    const varyNode = child(group, "varyColors");
    const varyColors = varyNode ? truthyAttr(varyNode) : undefined;
    const radarStyle =
      kind === "radarChart" ? attr(child(group, "radarStyle")) : undefined;
    const scatterStyle =
      kind === "scatterChart" ? attr(child(group, "scatterStyle")) : undefined;
    const stock =
      kind === "stockChart"
        ? {
            kind: nodes.length === 4 ? ("ohlc" as const) : ("hlc" as const),
            hiLowLines: Boolean(child(group, "hiLowLines")),
            upDownBars: Boolean(child(group, "upDownBars")),
          }
        : undefined;

    // --- Slice I: style/theme-aware configuration parsing ---
    const chartStyleNode = child(chart, "chartStyle");
    const chartStyle = chartStyleNode
      ? attr(child(chartStyleNode, "val"))
      : undefined;

    // Title visibility: c:autoTitleDeleted val="1" means hidden.
    const titleDeleted = titleNode && child(titleNode, "autoTitleDeleted");
    const titleVisible = titleDeleted ? !truthyAttr(titleDeleted) : undefined;

    // Legend visibility: c:legend/c:delete val="1" means hidden.
    const legendDelete = legend && child(legend, "delete");
    const legendVisible = legendDelete ? !truthyAttr(legendDelete) : undefined;

    // Axis visibility and titles.
    const isRadial = kind === "pieChart" || kind === "doughnutChart";
    const catAx = isRadial ? undefined : children(plot, "catAx")[0];
    const categoryAxisStyle = catAx ? axisStyle(catAx) : undefined;
    const valueAxisStyle = valueAxis ? axisStyle(valueAxis) : undefined;
    const gridlines = valueAxis ? gridlinesVisible(valueAxis) : undefined;

    const scaleNode = valueAxis && child(valueAxis, "scaling");
    const numericVal = (el: XmlElement | undefined): number | undefined => {
      const raw = attr(el)?.trim();
      return raw && NUMERIC_VALUE.test(raw) ? Number(raw) : undefined;
    };
    const parsedScale: NativeChartValueAxisScale = {};
    const scaleMin = scaleNode && numericVal(child(scaleNode, "min"));
    const scaleMax = scaleNode && numericVal(child(scaleNode, "max"));
    const scaleUnit = valueAxis && numericVal(child(valueAxis, "majorUnit"));
    if (scaleMin !== undefined) parsedScale.min = scaleMin;
    if (scaleMax !== undefined) parsedScale.max = scaleMax;
    if (scaleUnit !== undefined) parsedScale.majorUnit = scaleUnit;
    const scaleLog = scaleNode && numericVal(child(scaleNode, "logBase"));
    if (scaleLog !== undefined) parsedScale.logBase = scaleLog;
    const valueAxisScale =
      Object.keys(parsedScale).length && isValidValueAxisScale(parsedScale)
        ? parsedScale
        : undefined;

    const dateAxis = children(plot, "dateAx").some((axis) =>
      groupAxisIds.includes(
        String(unsigned(attr(child(axis, "axId")), 0xffffffff)),
      ),
    );

    let secondaryAxis: NativeChartModel["secondaryAxis"];
    if (combo?.secondaryValueAxis) {
      const axis = combo.secondaryValueAxis;
      const node = child(axis, "scaling");
      const sMin = node && numericVal(child(node, "min"));
      const sMax = node && numericVal(child(node, "max"));
      const sUnit = numericVal(child(axis, "majorUnit"));
      const sLog = node && numericVal(child(node, "logBase"));
      const scale: NativeChartValueAxisScale = {};
      if (sMin !== undefined) scale.min = sMin;
      if (sMax !== undefined) scale.max = sMax;
      if (sUnit !== undefined) scale.majorUnit = sUnit;
      if (sLog !== undefined) scale.logBase = sLog;
      const sFormat = formatCode(child(axis, "numFmt"));
      secondaryAxis = {
        ...(Object.keys(scale).length && isValidValueAxisScale(scale)
          ? { scale }
          : {}),
        ...(sFormat ? { numberFormat: sFormat } : {}),
      };
    }

    const style: NativeChartStyleConfig = {};
    const areaFill = colorOverride(child(root, "spPr"));
    if (areaFill) style.areaFill = areaFill;
    if (chartStyle) style.chartStyle = chartStyle;
    if (titleVisible !== undefined || title) {
      style.title = {};
      if (titleVisible !== undefined) style.title.visible = titleVisible;
      if (title) style.title.text = title;
    }
    if (legendVisible !== undefined || legendPosition) {
      style.legend = {};
      if (legendVisible !== undefined) style.legend.visible = legendVisible;
      if (legendPosition) style.legend.position = legendPosition;
    }
    if (categoryAxisStyle || valueAxisStyle || gridlines !== undefined) {
      style.axes = {};
      if (categoryAxisStyle) style.axes.category = categoryAxisStyle;
      if (valueAxisStyle) style.axes.value = valueAxisStyle;
      if (gridlines !== undefined) style.gridlines = { visible: gridlines };
    }
    const seriesColors = series
      .map((s) => s.seriesColor)
      .filter((c): c is string => Boolean(c));
    if (seriesColors.length) style.seriesColors = seriesColors;

    return {
      kind: "projected",
      chart: {
        kind,
        ...(title ? { title } : {}),
        ...(direction === "bar" || direction === "col" ? { direction } : {}),
        ...(grouping ? { grouping } : {}),
        ...(legendPosition ? { legendPosition } : {}),
        ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
        ...(numberFormat ? { numberFormat } : {}),
        ...(dataLabels ? { dataLabels } : {}),
        ...(firstSliceAngle === undefined ? {} : { firstSliceAngle }),
        ...(holeSize === undefined ? {} : { holeSize }),
        ...(varyColors === undefined ? {} : { varyColors }),
        ...(scatterStyle &&
        ["marker", "line", "lineMarker", "smooth", "smoothMarker"].includes(
          scatterStyle,
        )
          ? { scatterStyle }
          : {}),
        ...(Object.keys(style).length ? { style } : {}),
        ...(valueAxisScale ? { valueAxisScale } : {}),
        ...(dateAxis ? { dateAxis } : {}),
        ...(radarStyle ? { radarStyle } : {}),
        ...(stock ? { stock } : {}),
        ...(secondaryAxis ? { secondaryAxis } : {}),
        axisIds: groupAxisIds,
        series,
      },
    };
  } catch (error) {
    return {
      kind: "opaque",
      reason: error instanceof Error ? error.message : "invalid-chart",
    };
  }
}
