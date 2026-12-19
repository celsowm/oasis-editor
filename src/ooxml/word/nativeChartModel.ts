import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const MAX_XML_LENGTH = 4_000_000;
const MAX_POINTS = 10_000;
const MAX_SERIES = 128;

export type ChartKind =
  | "barChart"
  | "lineChart"
  | "pieChart"
  | "doughnutChart"
  | "areaChart"
  | "scatterChart";

export interface ChartPoint<T> {
  index: number;
  value: T | null;
}

/** Sparse indexed cache, never a positional zip of filtered values. */
export interface ChartCache<T> {
  count?: number;
  formula?: string;
  points: ChartPoint<T>[];
}

export interface ChartSeriesModel {
  index: number;
  order: number;
  name?: string;
  categories?: ChartCache<string>;
  xValues?: ChartCache<number>;
  values: ChartCache<number>;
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
}

export type NativeChartParseResult =
  | { kind: "projected"; chart: NativeChartModel }
  | { kind: "opaque"; reason: string };

const SUPPORTED_KINDS = new Set<string>([
  "barChart",
  "lineChart",
  "pieChart",
  "doughnutChart",
  "areaChart",
  "scatterChart",
]);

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
    points,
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
  const values = child(element, kind === "scatterChart" ? "yVal" : "val");
  if (!values || (kind === "scatterChart" && !x)) {
    throw new Error("missing-series-values");
  }
  return {
    index,
    order,
    ...(name == null ? {} : { name }),
    ...(categories ? { categories: cache(categories, (value) => value) } : {}),
    ...(x ? { xValues: cache(x, numeric) } : {}),
    values: cache(values, numeric),
  };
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
    const groups = children(plot).filter((element) =>
      /Chart$/.test(element.localName ?? ""),
    );
    if (
      groups.length !== 1 ||
      !SUPPORTED_KINDS.has(groups[0]!.localName ?? "")
    ) {
      return {
        kind: "opaque",
        reason: "unsupported-chart-family-or-combination",
      };
    }
    const group = groups[0]!;
    const kind = group.localName as ChartKind;
    const nodes = children(group, "ser");
    if (nodes.length === 0 || nodes.length > MAX_SERIES) {
      return { kind: "opaque", reason: "series-count-limit" };
    }
    const series = nodes.map((node) => seriesModel(node, kind));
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
    return {
      kind: "projected",
      chart: {
        kind,
        ...(title ? { title } : {}),
        ...(direction === "bar" || direction === "col" ? { direction } : {}),
        ...(grouping ? { grouping } : {}),
        ...(legendPosition ? { legendPosition } : {}),
        ...(externalDataRelationshipId ? { externalDataRelationshipId } : {}),
        axisIds: children(group, "axId").map((axis) =>
          String(unsigned(attr(axis), 0xffffffff)),
        ),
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
