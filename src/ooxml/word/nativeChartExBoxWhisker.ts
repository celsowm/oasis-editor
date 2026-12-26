import {
  type ChartExInput,
  assertAllowedAttributes,
  booleanAttr,
  child,
  children,
  dataLabelsModel,
  dimensionCache,
  readSeriesAxisIds,
  validateSeries,
  resolveSeriesData,
  numeric,
  parseSeriesShape,
  readAxes,
  readPresentation,
  stringValue,
  textOf,
} from "./nativeChartExCommon.js";
import { type Element as XmlElement } from "@xmldom/xmldom";
import {
  type BoxWhiskerSeriesSettings,
  type ChartCache,
  type ChartSeriesModel,
  type NativeChartModel,
  type NativeChartParseResult,
} from "./nativeChartModel.js";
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

/** Parse a box-and-whisker chartEx chart; all series share the boxWhisker layout. */
export function parseBoxWhiskerChart(
  input: ChartExInput,
): NativeChartParseResult {
  const { plot, seriesNodes } = input;

  const { axisIds, categoryAxis, valueAxes, categoryGapWidth } = readAxes(plot);
  if (valueAxes.length > 1) {
    return { kind: "opaque", reason: "ambiguous-chartex-value-axis" };
  }
  const valueAxis = valueAxes[0];

  let firstSeriesAxisIds: string[] = [];
  let firstCacheFormat: string | undefined;
  const series: ChartSeriesModel[] = [];
  for (const [position, node] of seriesNodes.entries()) {
    validateSeries(node);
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
    const axisIdsForSeries = readSeriesAxisIds(node, axisIds);
    if (position === 0) firstSeriesAxisIds = axisIdsForSeries;
    const dimensions = readBoxWhiskerDimensions(resolveSeriesData(input, node));
    const cacheFormat =
      dimensions.values.formatCode && dimensions.values.formatCode !== "General"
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

  const model: NativeChartModel = {
    kind: "boxWhiskerChart",
    ...readPresentation(input, categoryAxis, valueAxis, firstCacheFormat),
    ...(categoryGapWidth !== undefined
      ? { boxWhisker: { gapWidth: categoryGapWidth } }
      : {}),
    axisIds: firstSeriesAxisIds.length ? firstSeriesAxisIds : axisIds,
    series,
  };
  return { kind: "projected", chart: model };
}
