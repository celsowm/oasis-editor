import type { Element as XmlElement } from "@xmldom/xmldom";
import {
  comboLineGroup,
  type ChartCache,
  type NativeChartModel,
} from "./nativeChartModel.js";
import {
  parseChartFormula,
  type ParsedChartFormulaRange,
} from "./nativeChartWorkbook.js";
import {
  C,
  children,
  chartChild,
  chartChildren,
  uniqueChartChild,
  fail,
} from "./nativeChartDataXml.js";
import { cacheSpan } from "./nativeChartDataComparison.js";

interface CacheSource {
  cacheNode: XmlElement;
  localName: string;
  formula?: string;
}

function singleCacheSource(
  fieldNode: XmlElement,
  allowed: readonly string[],
): CacheSource {
  const sourceNodes = children(fieldNode).filter(
    (node) => node.namespaceURI === C,
  );
  if (sourceNodes.length !== 1) fail("unsupported-cache-source");
  const sourceNode = sourceNodes[0]!;
  const localName = sourceNode.localName ?? "";
  if (!allowed.includes(localName)) fail("unsupported-cache-source");
  const isRef = localName === "strRef" || localName === "numRef";
  const cacheName =
    localName === "strRef"
      ? "strCache"
      : localName === "numRef"
        ? "numCache"
        : localName;
  let cacheNode: XmlElement | undefined;
  if (isRef) {
    const cacheMatches = chartChildren(sourceNode, cacheName);
    if (cacheMatches.length !== 1) fail("missing-cache");
    cacheNode = cacheMatches[0]!;
  } else {
    cacheNode = sourceNode;
  }
  const formula = isRef
    ? (chartChild(sourceNode, "f")?.textContent ?? "").trim()
    : undefined;
  return {
    cacheNode,
    localName,
    ...(formula === undefined ? {} : { formula }),
  };
}

export interface CacheBinding {
  cache: CacheSource;
  range?: ParsedChartFormulaRange;
}

function bindCache(cache: CacheSource): CacheBinding {
  if (cache.localName === "strLit" || cache.localName === "numLit") {
    return { cache };
  }
  if (!cache.formula) fail("missing-cache-formula");
  const range = parseChartFormula(cache.formula);
  if (!range) fail("unsupported-formula");
  return { cache, range };
}

interface SeriesDom {
  element: XmlElement;
  index: number;
  order: number;
  plotAs?: "line";
  secondary?: true;
}

function parseGroupSeries(
  group: XmlElement,
  family: { plotAs?: "line"; secondary?: true },
): SeriesDom[] {
  return chartChildren(group, "ser").map((element) => {
    const idx = Number(chartChild(element, "idx")?.getAttribute("val"));
    const order = Number(chartChild(element, "order")?.getAttribute("val"));
    if (
      !Number.isSafeInteger(idx) ||
      idx < 0 ||
      !Number.isSafeInteger(order) ||
      order < 0
    ) {
      fail("invalid-series-identity");
    }
    return { element, index: idx, order, ...family };
  });
}

function parseSeriesDom(root: XmlElement): SeriesDom[] {
  const chart = uniqueChartChild(root, "chart");
  const plot = uniqueChartChild(chart, "plotArea");
  const groups = chartChildren(plot).filter((node) =>
    /Chart$/.test(node.localName ?? ""),
  );
  let series: SeriesDom[];
  if (groups.length === 1) {
    series = parseGroupSeries(groups[0]!, {});
  } else if (groups.length === 2) {
    // The same bounded bar/area + line combination accepted by the chart
    // projection parser. Each group's series keep their own family role.
    const combo = comboLineGroup(plot, groups);
    if (!combo) fail("unsupported-chart-family-or-combination");
    series = [
      ...parseGroupSeries(groups[0]!, {}),
      ...parseGroupSeries(combo.line, {
        plotAs: "line",
        ...(combo.secondaryValueAxis ? { secondary: true as const } : {}),
      }),
    ];
  } else {
    fail("unsupported-chart-family-or-combination");
  }
  if (
    new Set(series.map((item) => item.index)).size !== series.length ||
    new Set(series.map((item) => item.order)).size !== series.length
  ) {
    fail("invalid-series-identity");
  }
  series.sort((left, right) => left.order - right.order);
  return series;
}

type SeriesNameBinding =
  | { mode: "none" }
  | { mode: "direct"; v: XmlElement }
  | { mode: "ref"; cacheNode: XmlElement; range: ParsedChartFormulaRange };

function readSeriesNameDom(series: XmlElement): SeriesNameBinding {
  const tx = chartChild(series, "tx");
  if (!tx) return { mode: "none" };
  const v = chartChild(tx, "v");
  if (v) return { mode: "direct", v };
  if (chartChildren(tx, "strRef").length !== 1) fail("unsupported-series-name");
  const { cache, range } = bindCache(singleCacheSource(tx, ["strRef"]));
  if (!range || range.cellCount !== 1) fail("unsupported-series-name-formula");
  return { mode: "ref", cacheNode: cache.cacheNode, range };
}

function cacheBindingForField(
  series: XmlElement,
  fieldName: "val" | "xVal" | "yVal",
  local: "value" | "xValue",
): CacheBinding {
  const field = chartChild(series, fieldName);
  if (!field) fail("missing-series-" + local);
  const cache = singleCacheSource(field, ["numRef", "numLit"]);
  return bindCache(cache);
}

function categoryBinding(series: XmlElement): CacheBinding | undefined {
  const cat = chartChild(series, "cat");
  if (!cat) return undefined;
  const cache = singleCacheSource(cat, [
    "strRef",
    "strLit",
    "numRef",
    "numLit",
  ]);
  return bindCache(cache);
}

export interface SeriesBinding {
  element: XmlElement;
  name: SeriesNameBinding;
  values: CacheBinding;
  categories?: CacheBinding;
  xValues?: CacheBinding;
}

function checkShape(
  binding: CacheBinding,
  cache: ChartCache<number> | ChartCache<string> | undefined,
  pointCount: number,
): void {
  const span = cacheSpan(cache);
  if (
    binding.range
      ? binding.range.cellCount !== pointCount || span !== pointCount
      : span > pointCount
  ) {
    fail("unsupported-data-shape");
  }
}

export function bindChartSeries(
  root: XmlElement,
  model: NativeChartModel,
  pointCount: number,
): SeriesBinding[] {
  const series = parseSeriesDom(root);
  if (series.length !== model.series.length) fail("series-count-mismatch");
  for (const [index, dom] of series.entries()) {
    const source = model.series[index]!;
    if (dom.index !== source.index || dom.order !== source.order)
      fail("series-identity-mismatch");
    if (
      (dom.plotAs ?? undefined) !== (source.plotAs ?? undefined) ||
      (dom.secondary ?? undefined) !== (source.secondary ?? undefined)
    ) {
      fail("series-family-mismatch");
    }
  }
  const scatter = model.kind === "scatterChart";
  return series.map(({ element }, index) => {
    const source = model.series[index]!;
    const values = cacheBindingForField(
      element,
      scatter ? "yVal" : "val",
      "value",
    );
    checkShape(values, source.values, pointCount);
    const xValues = scatter
      ? cacheBindingForField(element, "xVal", "xValue")
      : undefined;
    if (xValues) checkShape(xValues, source.xValues, pointCount);
    const categories = categoryBinding(element);
    if (categories) {
      if (
        categories.cache.localName !== "strRef" &&
        categories.cache.localName !== "strLit"
      )
        fail("unsupported-category-cache");
      checkShape(categories, source.categories, pointCount);
    }
    const name = readSeriesNameDom(element);
    return { element, values, xValues, categories, name };
  });
}
