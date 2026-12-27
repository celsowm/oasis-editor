import type { Element as XmlElement } from "@xmldom/xmldom";
import {
  booleanAttr,
  child,
  children,
  dimensionCache,
  formatCode,
  levelCache,
  numeric,
  readPresentation,
  resolveSeriesData,
  stringValue,
  type ChartExInput,
} from "./nativeChartExCommon.js";
import type {
  ChartDataLabelModel,
  NativeChartModel,
  NativeChartParseResult,
} from "./nativeChartModel.js";

function parentLayout(
  series: XmlElement,
): NonNullable<NativeChartModel["treemap"]>["parentLabels"] {
  const layout = child(series, "layoutPr");
  if (!layout) return "none";
  const entries = children(layout);
  if (!entries.length) return "none";
  if (entries.length === 1 && entries[0]!.localName === "parentLabelLayout") {
    const value = entries[0]!.getAttribute("val");
    if (value === "none" || value === "banner" || value === "overlapping") {
      return value;
    }
  }
  throw new Error("unsupported-chartex-layout-properties");
}

function labels(series: XmlElement): {
  showCategory: boolean;
  dataLabels?: ChartDataLabelModel;
} {
  const node = child(series, "dataLabels");
  if (!node) return { showCategory: true };
  const visibility = child(node, "visibility");
  if (
    children(node).some(
      (item) => item.localName !== "visibility" && item.localName !== "numFmt",
    ) ||
    children(node, "visibility").length > 1 ||
    children(node, "numFmt").length > 1 ||
    booleanAttr(visibility, "seriesName") ||
    (node.hasAttribute("pos") && node.getAttribute("pos") !== "ctr")
  ) {
    throw new Error("unsupported-chartex-treemap-labels");
  }
  const code = formatCode(child(node, "numFmt"));
  return {
    showCategory: booleanAttr(visibility, "categoryName") ?? true,
    dataLabels: {
      showValue: booleanAttr(visibility, "value") ?? false,
      ...(code ? { formatCode: code } : {}),
    },
  };
}

export function parseTreemapChart(
  input: ChartExInput,
  series: XmlElement,
): NativeChartParseResult {
  if (
    ["dataId", "layoutPr", "dataLabels"].some(
      (name) => children(series, name).length > 1,
    )
  ) {
    throw new Error("duplicate-chartex-treemap-properties");
  }
  if (child(input.plot, "axis") || child(series, "axisId")) {
    throw new Error("unsupported-chartex-treemap-axis");
  }
  if (
    children(series).some(
      (item) =>
        !["tx", "dataLabels", "dataId", "layoutPr"].includes(
          item.localName ?? "",
        ),
    )
  ) {
    throw new Error("unsupported-chartex-series-styling");
  }
  const data = resolveSeriesData(input, series);
  const dimensions = children(data);
  const names = child(data, "strDim");
  const sizes = child(data, "numDim");
  if (
    dimensions.length !== 2 ||
    names?.getAttribute("type") !== "cat" ||
    sizes?.getAttribute("type") !== "size"
  ) {
    throw new Error("unsupported-chartex-treemap-dimensions");
  }
  const levels = children(names, "lvl");
  if (!levels.length || levels.length > 8) {
    throw new Error("invalid-chartex-treemap-levels");
  }
  const values = dimensionCache(
    sizes,
    (text) => {
      const value = numeric(text);
      if (value === null && text.trim())
        throw new Error("invalid-chartex-treemap-size");
      return value;
    },
    { numericFormat: true },
  );
  const categories = levelCache(levels[0]!, stringValue);
  const parents = levels
    .slice(1)
    .map((level) => levelCache(level, stringValue));
  if ([categories, ...parents].some((cache) => cache.count !== values.count)) {
    throw new Error("inconsistent-chartex-treemap-count");
  }
  const { showCategory, dataLabels } = labels(series);
  return {
    kind: "projected",
    chart: {
      kind: "treemapChart",
      ...readPresentation(input, undefined, undefined, values.formatCode),
      axisIds: [],
      series: [{ index: 0, order: 0, categories, values }],
      treemap: { parents, parentLabels: parentLayout(series), showCategory },
      ...(dataLabels ? { dataLabels } : {}),
    },
  };
}
