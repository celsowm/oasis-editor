import {
  type ChartExInput,
  booleanAttr,
  cacheSpan,
  child,
  children,
  projectSeries,
  readSeries,
  readSingleSeriesAxes,
  unsigned,
} from "./nativeChartExCommon.js";
import { type Element as XmlElement } from "@xmldom/xmldom";
import {
  NATIVE_CHART_MAX_POINTS,
  type NativeChartParseResult,
} from "./nativeChartModel.js";

export function parseFunnelChart(
  input: ChartExInput,
  seriesNode: XmlElement,
): NativeChartParseResult {
  const data = readSeries(input, seriesNode, true);
  const layoutPr = child(seriesNode, "layoutPr");
  if (layoutPr && children(layoutPr).length)
    throw new Error("unsupported-chartex-layout-properties");
  const axes = readSingleSeriesAxes(input, seriesNode);
  if (axes.valueAxis) throw new Error("unsupported-chartex-funnel-value-axis");
  return projectSeries(input, data, axes, { kind: "funnelChart" });
}

export function parseWaterfallChart(
  input: ChartExInput,
  seriesNode: XmlElement,
): NativeChartParseResult {
  const data = readSeries(input, seriesNode, true);
  const layoutPr = child(seriesNode, "layoutPr");
  const pointCount = Math.max(
    cacheSpan(data.values),
    cacheSpan(data.categories),
  );
  if (layoutPr) {
    if (
      children(layoutPr).some(
        (item) =>
          item.localName !== "subtotals" && item.localName !== "visibility",
      )
    ) {
      throw new Error("unsupported-chartex-layout-properties");
    }
    const layoutVisibility = child(layoutPr, "visibility");
    if (
      layoutVisibility &&
      booleanAttr(layoutVisibility, "connectorLines") === true
    ) {
      throw new Error("unsupported-chartex-connector-lines");
    }
  }
  const subtotalsNode = layoutPr && child(layoutPr, "subtotals");
  const subtotalSet = new Set<number>();
  if (subtotalsNode) {
    for (const entry of children(subtotalsNode, "idx")) {
      const index = unsigned(
        entry.getAttribute("val"),
        NATIVE_CHART_MAX_POINTS - 1,
      );
      if (subtotalSet.has(index)) {
        throw new Error("duplicate-chartex-subtotal-index");
      }
      if (index >= pointCount) {
        throw new Error("invalid-chartex-subtotal-index");
      }
      subtotalSet.add(index);
    }
  }
  const subtotals = [...subtotalSet].sort((a, b) => a - b);

  return projectSeries(input, data, readSingleSeriesAxes(input, seriesNode), {
    kind: "waterfallChart",
    waterfall: { subtotals },
  });
}
