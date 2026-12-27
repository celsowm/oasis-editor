import { parseBoxWhiskerChart } from "./nativeChartExBoxWhisker.js";
import { parseTreemapChart } from "./nativeChartExTreemap.js";
import { parseSunburstChart } from "./nativeChartExSunburst.js";
import { parseColumnChart } from "./nativeChartExColumn.js";
import {
  parseFunnelChart,
  parseWaterfallChart,
} from "./nativeChartExWaterfall.js";
import {
  CX,
  type ChartExInput,
  child,
  children,
  unsigned,
  validateSeries,
} from "./nativeChartExCommon.js";
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import {
  NATIVE_CHART_MAX_SERIES,
  type NativeChartParseResult,
} from "./nativeChartModel.js";

const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAX_XML_LENGTH = 4_000_000;

/** Bounded, read-only projection of supported chartEx layouts. */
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

    const input: ChartExInput = {
      root,
      chart,
      plot,
      seriesNodes,
      dataById,
      ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
    };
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

      return parseBoxWhiskerChart(input);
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

    const parser = singleSeriesParsers.get(layoutId);
    if (!parser)
      return { kind: "opaque", reason: "unsupported-chartex-layout" };
    validateSeries(seriesNode);
    return parser(input, seriesNode, lineNode);
  } catch (error) {
    return {
      kind: "opaque",
      reason: error instanceof Error ? error.message : "invalid-chartex",
    };
  }
}

const singleSeriesParsers = new Map<
  string,
  (
    input: ChartExInput,
    seriesNode: XmlElement,
    lineNode?: XmlElement,
  ) => NativeChartParseResult
>([
  ["waterfall", parseWaterfallChart],
  ["funnel", parseFunnelChart],
  ["treemap", parseTreemapChart],
  ["sunburst", parseSunburstChart],
  ["clusteredColumn", parseColumnChart],
]);
