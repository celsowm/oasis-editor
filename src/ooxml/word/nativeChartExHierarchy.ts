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
  ChartCache,
  ChartDataLabelModel,
  NativeChartModel,
} from "./nativeChartModel.js";

export type ChartExHierarchyFamily = "treemap" | "sunburst";

export interface ParsedChartExHierarchy {
  categories: ChartCache<string>;
  values: ChartCache<number>;
  parents: ChartCache<string>[];
  showCategory: boolean;
  dataLabels?: ChartDataLabelModel;
  presentation: Pick<
    NativeChartModel,
    | "title"
    | "legendPosition"
    | "externalDataRelationshipId"
    | "numberFormat"
    | "style"
    | "valueAxisScale"
  >;
}

function labels(
  series: XmlElement,
  family: ChartExHierarchyFamily,
): {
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
    throw new Error(`unsupported-chartex-${family}-labels`);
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

/**
 * Shared ChartEx hierarchy reader for treemap and sunburst: one series with
 * leaf-first `cat` string levels (sparse parent labels carried forward) and a
 * numeric `size` dimension. The returned parents stay leaf-inner-to-root-outer;
 * layouts reverse them when building their tree.
 */
export function parseChartExHierarchy(
  input: ChartExInput,
  series: XmlElement,
  family: ChartExHierarchyFamily,
  allowedSeriesChildren: readonly string[],
): ParsedChartExHierarchy {
  if (
    ["dataId", "layoutPr", "dataLabels"].some(
      (name) => children(series, name).length > 1,
    )
  ) {
    throw new Error(`duplicate-chartex-${family}-properties`);
  }
  if (child(input.plot, "axis") || child(series, "axisId")) {
    throw new Error(`unsupported-chartex-${family}-axis`);
  }
  if (family === "sunburst" && child(series, "layoutPr")) {
    throw new Error("unsupported-chartex-sunburst-layout");
  }
  if (
    children(series).some(
      (item) => !allowedSeriesChildren.includes(item.localName ?? ""),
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
    throw new Error(`unsupported-chartex-${family}-dimensions`);
  }
  const levels = children(names, "lvl");
  if (!levels.length || levels.length > 8) {
    throw new Error(`invalid-chartex-${family}-levels`);
  }
  const values = dimensionCache(
    sizes,
    (text) => {
      const value = numeric(text);
      if (value === null && text.trim()) {
        throw new Error(`invalid-chartex-${family}-size`);
      }
      return value;
    },
    { numericFormat: true },
  );
  const categories = levelCache(levels[0]!, stringValue);
  const parents = levels
    .slice(1)
    .map((level) => levelCache(level, stringValue));
  if ([categories, ...parents].some((cache) => cache.count !== values.count)) {
    throw new Error(`inconsistent-chartex-${family}-count`);
  }
  const { showCategory, dataLabels } = labels(series, family);
  return {
    categories,
    values,
    parents,
    showCategory,
    ...(dataLabels ? { dataLabels } : {}),
    presentation: readPresentation(
      input,
      undefined,
      undefined,
      values.formatCode,
    ),
  };
}
