/**
 * OX-021 / OX-022 slice A — typed projection of chart and SmartArt payloads.
 *
 * Word stores chart/SmartArt data in related OPC parts, not in the story XML.
 * This module resolves the relationship id from the story and, when the cached
 * part bytes are supplied, projects a narrow typed view (chart kind, cached
 * series/categories, diagram node texts). It never fetches external targets,
 * never edits cached data, and fails closed to `undefined`/opaque for unknown
 * or malformed parts. Editing and visual fidelity are explicitly not claimed.
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import { WORD_NS } from "./drawingSceneInventory.js";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export interface ChartSeriesProjection {
  name?: string;
  categories: string[];
  values: number[];
}

export interface ChartProjection {
  kind: "chart";
  chartType: string;
  title?: string;
  series: ChartSeriesProjection[];
  relationshipId?: string;
  /** Cached data is read-only until a workbook synchronization path exists. */
  preserveOnly: true;
}

export interface DiagramProjection {
  kind: "diagram";
  relationshipIds: string[];
  layoutType?: string;
  nodeTexts: string[];
  preserveOnly: true;
}

export type ChartOrDiagramProjection =
  ChartProjection | DiagramProjection | { kind: "opaque"; reason: string };

function parse(
  xml: string,
): ReturnType<DOMParser["parseFromString"]> | undefined {
  try {
    const document = new DOMParser().parseFromString(xml, "application/xml");
    return document.getElementsByTagName("parsererror").length > 0
      ? undefined
      : document;
  } catch {
    return undefined;
  }
}

function first(
  element: XmlElement | undefined,
  namespace: string,
  name: string,
): XmlElement | undefined {
  return element?.getElementsByTagNameNS(namespace, name)[0];
}

function textOf(element: XmlElement | undefined): string | undefined {
  const text = element?.textContent?.trim();
  return text && text.length <= 4096 ? text : undefined;
}

/** Resolve the first `c:chart`/`dgm:relIds` reference in a story. */
export function findChartOrDiagramReference(storyXml: string):
  | {
      kind: "chart" | "diagram";
      relationshipId?: string;
    }
  | undefined {
  const document = parse(storyXml);
  if (!document) return undefined;
  for (const drawing of Array.from(
    document.getElementsByTagNameNS(WORD_NS, "drawing"),
  )) {
    const chart = first(drawing, C, "chart") ?? first(drawing, CX, "chart");
    if (chart) {
      const relationshipId = chart.getAttributeNS(R, "id");
      return {
        kind: "chart",
        ...(relationshipId ? { relationshipId } : {}),
      };
    }
    const relIds = first(drawing, DG, "relIds");
    if (relIds) {
      // CT_RelIds attributes belong to the relationships namespace.
      const relationshipId = relIds.getAttributeNS(R, "dm");
      return {
        kind: "diagram",
        ...(relationshipId ? { relationshipId } : {}),
      };
    }
  }
  return undefined;
}

/** Project a cached `word/charts/*.xml` part into read-only series data. */
export function projectCachedChart(
  chartXml: string,
): ChartProjection | undefined {
  const document = parse(chartXml);
  if (!document) return undefined;
  const root = document.documentElement as unknown as XmlElement | null;
  if (!root || root.namespaceURI !== C || root.localName !== "chartSpace") {
    return undefined;
  }
  const plot = first(root, C, "plotArea");
  const chartType =
    (
      [
        "barChart",
        "lineChart",
        "pieChart",
        "areaChart",
        "scatterChart",
        "radarChart",
        "bubbleChart",
        "stockChart",
      ] as const
    ).find((name) => first(plot, C, name)) ?? "unknown";
  const series: ChartSeriesProjection[] = [];
  const seriesNodes = Array.from(
    plot?.getElementsByTagNameNS(C, "ser") ?? [],
  ) as unknown as XmlElement[];
  for (const node of seriesNodes) {
    const name = textOf(first(node, C, "tx"));
    const categoryNode = first(node, C, "cat");
    const valueNode = first(node, C, "val");
    const pointsOf = (parent: XmlElement | undefined): XmlElement[] =>
      Array.from(
        parent?.getElementsByTagNameNS(C, "pt") ?? [],
      ) as unknown as XmlElement[];
    const categories = pointsOf(categoryNode)
      .map((point) => textOf(first(point, C, "v")) ?? "")
      .filter(Boolean);
    const values = pointsOf(valueNode)
      .map((point) => Number(textOf(first(point, C, "v"))))
      .filter((value) => Number.isFinite(value));
    series.push({
      ...(name ? { name } : {}),
      categories: categories.slice(0, 1000),
      values: values.slice(0, 1000),
    });
  }
  return {
    kind: "chart",
    chartType,
    ...(textOf(first(root, C, "title"))
      ? { title: textOf(first(root, C, "title"))! }
      : {}),
    series,
    preserveOnly: true,
  };
}

/** Project a cached `word/diagrams/data*.xml` part into node texts. */
export function projectCachedDiagram(
  dataXml: string,
): DiagramProjection | undefined {
  const document = parse(dataXml);
  if (!document) return undefined;
  const root = document.documentElement as unknown as XmlElement | null;
  if (!root || root.namespaceURI !== DG || root.localName !== "dataModel") {
    return undefined;
  }
  const points = Array.from(
    root.getElementsByTagNameNS(DG, "pt"),
  ) as unknown as XmlElement[];
  const nodeTexts = points
    .map((point) => textOf(first(point, DG, "t")))
    .filter((text): text is string => !!text)
    .slice(0, 1000);
  return {
    kind: "diagram",
    relationshipIds: [],
    nodeTexts,
    preserveOnly: true,
  };
}
