import {
  type ChartExInput,
  NUMERIC_VALUE,
  assertAllowedAttributes,
  booleanAttr,
  child,
  children,
  formatCode,
  lineColorOverride,
  projectSeries,
  readAxes,
  readScale,
  readSeries,
  readSeriesAxisIds,
  readSingleSeriesAxes,
  unsigned,
  validateSeries,
} from "./nativeChartExCommon.js";
import { type Element as XmlElement } from "@xmldom/xmldom";
import {
  type NativeChartModel,
  type NativeChartParseResult,
} from "./nativeChartModel.js";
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

function parseParetoChart(
  input: ChartExInput,
  seriesNode: XmlElement,
  lineNode: XmlElement,
  columnIndex: number,
): NativeChartParseResult {
  validateSeries(lineNode);
  if (lineNode.hasAttribute("ownerIdx")) {
    const ownerRaw = lineNode.getAttribute("ownerIdx")?.trim() ?? "";
    const owner = /^\d+$/.test(ownerRaw) ? Number(ownerRaw) : Number.NaN;
    if (!Number.isSafeInteger(owner) || owner !== columnIndex) {
      throw new Error("unsupported-chartex-pareto-owner");
    }
  }
  if (
    children(lineNode).some(
      (item) => item.localName !== "spPr" && item.localName !== "axisId",
    )
  ) {
    throw new Error("unsupported-chartex-pareto-line-series");
  }

  const layoutPr = child(seriesNode, "layoutPr");
  const binning = layoutPr && child(layoutPr, "binning");
  const aggregation = layoutPr && child(layoutPr, "aggregation");
  if (layoutPr) {
    assertAllowedAttributes(layoutPr, new Set());
    if (children(layoutPr).length !== (binning || aggregation ? 1 : 0))
      throw new Error("unsupported-chartex-layout-properties");
  }
  if (aggregation) {
    assertAllowedAttributes(aggregation, new Set());
    if (children(aggregation).length)
      throw new Error("unsupported-chartex-layout-properties");
  }
  const histogram = binning ? parseHistogramBinning(binning) : undefined;
  const data = readSeries(input, seriesNode, true);
  if (aggregation && !data.categories)
    throw new Error("unsupported-chartex-pareto-categories");
  const useBins = histogram !== undefined || !data.categories;
  const { categoryAxis, axisIds, valueAxes, categoryGapWidth } = readAxes(
    input.plot,
  );
  readSeriesAxisIds(seriesNode, axisIds);
  const lineAxisIds = readSeriesAxisIds(lineNode, axisIds);
  let valueAxis: XmlElement | undefined;
  let secondaryValueAxis: XmlElement;
  if (!categoryAxis || valueAxes.length !== 2) {
    throw new Error("unsupported-chartex-pareto-axes");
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
      throw new Error("unsupported-chartex-pareto-line-axis");
    }
    secondaryValueAxis = lineValueAxes[0]!;
  }
  valueAxis = valueAxes.find((axis) => axis !== secondaryValueAxis);
  const unitsNode = child(secondaryValueAxis, "units");
  if (unitsNode && unitsNode.getAttribute("unit")?.trim() !== "percentage") {
    throw new Error("unsupported-chartex-pareto-axis");
  }

  const scale = readScale(secondaryValueAxis);
  const axisFormat = formatCode(child(secondaryValueAxis, "numFmt")) ?? "0%";
  const hidden = booleanAttr(secondaryValueAxis, "hidden");
  const hasTickLabels = Boolean(child(secondaryValueAxis, "tickLabels"));

  const secondaryAxis = {
    ...(scale ? { scale } : {}),
    numberFormat: axisFormat,
    ...(hidden === true || !hasTickLabels ? { visible: false } : {}),
  };

  const lineColor = lineColorOverride(child(lineNode, "spPr"));
  return projectSeries(
    input,
    data,
    { categoryAxis, valueAxis, axisIds },
    {
      kind: "paretoChart",
      secondaryAxis,
      pareto: {
        source: useBins ? "bins" : "categories",
        ...(lineColor ? { lineColor } : {}),
        ...(categoryGapWidth !== undefined
          ? { gapWidth: categoryGapWidth }
          : {}),
      },
      ...(useBins ? { histogram: histogram ?? { intervalClosed: "r" } } : {}),
    },
  );
}

function parseHistogramChart(
  input: ChartExInput,
  seriesNode: XmlElement,
): NativeChartParseResult {
  const layoutPr = child(seriesNode, "layoutPr");
  const binning = layoutPr && child(layoutPr, "binning");
  if (!binning) throw new Error("unsupported-chartex-layout");
  if (layoutPr && children(layoutPr).length !== 1)
    throw new Error("unsupported-chartex-layout-properties");
  const histogram = parseHistogramBinning(binning);
  const data = readSeries(input, seriesNode, false);
  const axes = readSingleSeriesAxes(input, seriesNode);
  if (!axes.categoryAxis || !axes.valueAxis)
    throw new Error("unsupported-chartex-histogram-axes");
  return projectSeries(input, data, axes, {
    kind: "histogramChart",
    histogram,
  });
}

export function parseColumnChart(
  input: ChartExInput,
  seriesNode: XmlElement,
  lineNode?: XmlElement,
): NativeChartParseResult {
  const layoutPr = child(seriesNode, "layoutPr");
  const binnings = layoutPr ? children(layoutPr, "binning") : [];
  const aggregations = layoutPr ? children(layoutPr, "aggregation") : [];
  if (binnings.length + aggregations.length > 1)
    throw new Error("unsupported-chartex-layout-properties");
  return lineNode
    ? parseParetoChart(
        input,
        seriesNode,
        lineNode,
        input.seriesNodes.indexOf(seriesNode),
      )
    : parseHistogramChart(input, seriesNode);
}
