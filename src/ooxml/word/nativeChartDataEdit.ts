import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type {
  ChartCache,
  ChartDataLabelModel,
  ChartKind,
  ChartPoint,
  ChartSeriesModel,
  NativeChartModel,
} from "./nativeChartModel.js";
import { parseNativeChart } from "./nativeChartModel.js";
import { resolveNativeChartRun } from "./nativeChartSource.js";
import {
  patchNativeWorkbookSheet,
  parseChartFormula,
  readNativeWorkbook,
  resolveWorkbookSheet,
  type CellWriteValue,
  type ParsedChartFormulaRange,
  type SheetCellWrite,
} from "./nativeChartWorkbook.js";
import { inspectDocxOpaqueObjects } from "./opaqueObjects.js";

const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const MAX_CHART_XML = 4_000_000;

export interface NativeChartDataEditPlan {
  original: Pick<EditorDocxOpaqueObject, "ownerPath" | "ordinal" | "signature">;
  chartPath: string;
  chartXml: string;
  workbookPath?: string;
  sheetUpdates: Array<{ path: string; xml: string }>;
}

export type NativeChartDataEditResult =
  | { kind: "planned"; plan: NativeChartDataEditPlan }
  | { kind: "unchanged" }
  | { kind: "unsupported"; reason: string };

type FailReason = string;

function fail(reason: FailReason): never {
  throw new Error(reason);
}

function children(parent: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) result.push(node as XmlElement);
  }
  return result;
}

function chartChildren(parent: XmlElement, name?: string): XmlElement[] {
  return children(parent).filter(
    (node) =>
      node.namespaceURI === C &&
      (name === undefined || node.localName === name),
  );
}

function chartChild(parent: XmlElement, name: string): XmlElement | undefined {
  return chartChildren(parent, name)[0];
}

function uniqueChartChild(parent: XmlElement, name: string): XmlElement {
  const matches = chartChildren(parent, name);
  if (matches.length !== 1) fail("ambiguous-" + name);
  return matches[0]!;
}

function parseChartXml(xml: string): XmlDocument {
  if (xml.length > MAX_CHART_XML || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    fail("unsafe-chart-xml");
  }
  const document = new DOMParser({
    onError: (): never => {
      fail("malformed-chart-xml");
    },
  }).parseFromString(xml, "application/xml");
  if (!document.documentElement) fail("missing-chart-root");
  return document;
}

function chartPrefix(document: XmlDocument): string {
  const root = document.documentElement;
  if (root?.namespaceURI === C) return root.prefix ?? "";
  const first = Array.from(root?.getElementsByTagNameNS(C, "*") ?? []).find(
    (node) => (node as XmlElement).namespaceURI === C,
  ) as XmlElement | undefined;
  return first?.prefix ?? "c";
}

function createChartElement(
  document: XmlDocument,
  localName: string,
): XmlElement {
  const prefix = chartPrefix(document);
  return document.createElementNS(
    C,
    prefix ? `${prefix}:${localName}` : localName,
  ) as unknown as XmlElement;
}

function setChartText(
  document: XmlDocument,
  element: XmlElement,
  text: string,
): void {
  while (element.firstChild) element.removeChild(element.firstChild);
  element.appendChild(document.createTextNode(text));
}

function insertChartChildInOrder(
  document: XmlDocument,
  parent: XmlElement,
  element: XmlElement,
  successors: readonly string[],
): void {
  const next = children(parent).find(
    (child) =>
      child.namespaceURI === C && successors.includes(child.localName ?? ""),
  );
  if (next) parent.insertBefore(element, next);
  else parent.appendChild(element);
}

function serializeNumber(value: number): string {
  return Number.isFinite(value) && !Object.is(value, -0) ? String(value) : "0";
}

function cacheSpan(
  cache: ChartCache<number> | ChartCache<string> | undefined,
): number {
  if (!cache) return 0;
  let span =
    Number.isInteger(cache.count) && (cache.count ?? 0) > 0
      ? (cache.count ?? 0)
      : 0;
  for (const point of cache.points) {
    if (Number.isInteger(point.index) && point.index >= 0) {
      span = Math.max(span, point.index + 1);
    }
  }
  return span;
}

function modelPointCount(model: NativeChartModel): number {
  let count = 1;
  for (const series of model.series) {
    count = Math.max(
      count,
      cacheSpan(series.values),
      cacheSpan(series.categories),
      cacheSpan(series.xValues),
    );
  }
  return count;
}

function cachePointValue<T>(
  cache: ChartCache<T> | undefined,
  index: number,
): T | null {
  const point = cache?.points.find((item) => item.index === index);
  return point?.value ?? null;
}

function normalizedNumber(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Object.is(value, -0)
      ? 0
      : value
    : null;
}

function normalizedString(value: string | null): string {
  return typeof value === "string" ? value : "";
}

function sameNumbers(
  left: ChartCache<number> | undefined,
  right: ChartCache<number> | undefined,
  pointCount: number,
): boolean {
  for (let index = 0; index < pointCount; index += 1) {
    if (
      normalizedNumber(cachePointValue(left, index)) !==
      normalizedNumber(cachePointValue(right, index))
    ) {
      return false;
    }
  }
  return true;
}

function sameStrings(
  left: ChartCache<string> | undefined,
  right: ChartCache<string> | undefined,
  pointCount: number,
): boolean {
  for (let index = 0; index < pointCount; index += 1) {
    if (
      normalizedString(cachePointValue(left, index)) !==
      normalizedString(cachePointValue(right, index))
    ) {
      return false;
    }
  }
  return true;
}

function sameProjectedData(
  actual: NativeChartModel,
  expected: NativeChartModel,
  pointCount: number,
): boolean {
  if (actual.series.length !== expected.series.length) return false;
  for (let i = 0; i < actual.series.length; i += 1) {
    const a = actual.series[i]!;
    const e = expected.series[i]!;
    if (
      a.index !== e.index ||
      a.order !== e.order ||
      (a.name ?? "") !== (e.name ?? "") ||
      (a.formatCode ?? "") !== (e.formatCode ?? "") ||
      !sameNumbers(a.values, e.values, pointCount) ||
      !sameStrings(a.categories, e.categories, pointCount) ||
      !sameNumbers(a.xValues, e.xValues, pointCount)
    ) {
      return false;
    }
  }
  return true;
}

function sameDataLabels(
  left: ChartDataLabelModel | undefined,
  right: ChartDataLabelModel | undefined,
): boolean {
  if (!left || !right) return left === right;
  return (
    left.showValue === right.showValue &&
    left.position === right.position &&
    left.formatCode === right.formatCode
  );
}

function sameChartMetadata(
  left: NativeChartModel,
  right: NativeChartModel,
): boolean {
  return (
    left.kind === right.kind &&
    left.title === right.title &&
    left.direction === right.direction &&
    left.grouping === right.grouping &&
    left.legendPosition === right.legendPosition &&
    left.externalDataRelationshipId === right.externalDataRelationshipId &&
    left.numberFormat === right.numberFormat &&
    left.firstSliceAngle === right.firstSliceAngle &&
    left.holeSize === right.holeSize &&
    left.varyColors === right.varyColors &&
    left.scatterStyle === right.scatterStyle &&
    sameDataLabels(left.dataLabels, right.dataLabels) &&
    left.axisIds.length === right.axisIds.length &&
    left.axisIds.every((id, index) => id === right.axisIds[index])
  );
}

interface SeriesPatch {
  source: ChartSeriesModel;
  next: ChartSeriesModel;
  nameChanged: boolean;
  valuesChanged: boolean;
  categoriesChanged: boolean;
  xValuesChanged: boolean;
}

function compareSeries(
  sourceModel: NativeChartModel,
  nextModel: NativeChartModel,
  pointCount: number,
): SeriesPatch[] | undefined {
  if (sourceModel.series.length !== nextModel.series.length) return undefined;
  const patches: SeriesPatch[] = [];
  for (let i = 0; i < sourceModel.series.length; i += 1) {
    const source = sourceModel.series[i]!;
    const next = nextModel.series[i]!;
    if (
      source.index !== next.index ||
      source.order !== next.order ||
      source.formatCode !== next.formatCode
    ) {
      return undefined;
    }
    const scatter = sourceModel.kind === "scatterChart";
    patches.push({
      source,
      next,
      nameChanged: (source.name ?? "") !== (next.name ?? ""),
      valuesChanged: !sameNumbers(source.values, next.values, pointCount),
      categoriesChanged: scatter
        ? false
        : !sameStrings(source.categories, next.categories, pointCount),
      xValuesChanged: scatter
        ? !sameNumbers(source.xValues, next.xValues, pointCount)
        : false,
    });
  }
  return patches;
}

interface CacheSource {
  fieldNode: XmlElement;
  sourceNode: XmlElement;
  cacheNode: XmlElement;
  localName: string;
  cacheName: string;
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
    fieldNode,
    sourceNode,
    cacheNode,
    localName,
    cacheName,
    ...(formula === undefined ? {} : { formula }),
  };
}

interface CacheBinding {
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

function numberPoints(
  cache: ChartCache<number>,
  pointCount: number,
): ChartPoint<number>[] {
  const points: ChartPoint<number>[] = [];
  for (let index = 0; index < pointCount; index += 1) {
    const value = normalizedNumber(cachePointValue(cache, index));
    if (value !== null) points.push({ index, value });
  }
  return points;
}

function stringPoints(
  cache: ChartCache<string>,
  pointCount: number,
): ChartPoint<string>[] {
  const points: ChartPoint<string>[] = [];
  for (let index = 0; index < pointCount; index += 1) {
    const value = normalizedString(cachePointValue(cache, index));
    if (value !== "") points.push({ index, value });
  }
  return points;
}

function rewriteCache(
  document: XmlDocument,
  cacheNode: XmlElement,
  kind: "number" | "string",
  points: readonly ChartPoint<number | string>[],
  count: number,
): void {
  const preserved = chartChildren(cacheNode).filter(
    (node) => node.localName !== "pt" && node.localName !== "ptCount",
  );
  const before = preserved.filter((node) => node.localName !== "extLst");
  const after = preserved.filter((node) => node.localName === "extLst");
  while (cacheNode.firstChild) cacheNode.removeChild(cacheNode.firstChild);
  for (const node of before) cacheNode.appendChild(node);
  const ptCount = createChartElement(document, "ptCount");
  ptCount.setAttribute("val", String(count));
  cacheNode.appendChild(ptCount);
  for (const point of points) {
    const pt = createChartElement(document, "pt");
    pt.setAttribute("idx", String(point.index));
    const v = createChartElement(document, "v");
    if (kind === "number") {
      setChartText(
        document,
        v,
        serializeNumber(typeof point.value === "number" ? point.value : 0),
      );
    } else {
      setChartText(
        document,
        v,
        typeof point.value === "string" ? point.value : "",
      );
    }
    pt.appendChild(v);
    cacheNode.appendChild(pt);
  }
  for (const node of after) cacheNode.appendChild(node);
}

interface PendingWorkbookWrites {
  bySheet: Map<string, Map<string, SheetCellWrite>>;
}

function recordWrites(
  writes: PendingWorkbookWrites,
  range: ParsedChartFormulaRange | undefined,
  values: readonly CellWriteValue[],
): void {
  if (!range) return;
  if (range.cellCount !== values.length) fail("formula-cell-count-mismatch");
  let sheet = writes.bySheet.get(range.sheetName);
  if (!sheet) {
    sheet = new Map();
    writes.bySheet.set(range.sheetName, sheet);
  }
  for (let index = 0; index < values.length; index += 1) {
    const cell = range.cellAt(index);
    if (!cell) fail("formula-cell-count-mismatch");
    const key = `${cell.row}:${cell.col}`;
    const existing = sheet.get(key);
    if (
      existing &&
      JSON.stringify(existing.value) !== JSON.stringify(values[index])
    ) {
      fail("conflicting-workbook-write");
    }
    sheet.set(key, { ...cell, value: values[index]! });
  }
}

function cellWritesForNumbers(
  cache: ChartCache<number>,
  pointCount: number,
): CellWriteValue[] {
  return Array.from({ length: pointCount }, (_, index): CellWriteValue => {
    const value = normalizedNumber(cachePointValue(cache, index));
    return value === null ? { kind: "blank" } : { kind: "number", value };
  });
}

function cellWritesForStrings(
  cache: ChartCache<string>,
  pointCount: number,
): CellWriteValue[] {
  return Array.from({ length: pointCount }, (_, index): CellWriteValue => {
    const value = normalizedString(cachePointValue(cache, index));
    return value === "" ? { kind: "blank" } : { kind: "string", value };
  });
}

interface SeriesDom {
  element: XmlElement;
  index: number;
  order: number;
}

function parseSeriesDom(root: XmlElement): SeriesDom[] {
  const chart = uniqueChartChild(root, "chart");
  const plot = uniqueChartChild(chart, "plotArea");
  const groups = chartChildren(plot).filter((node) =>
    /Chart$/.test(node.localName ?? ""),
  );
  if (groups.length !== 1) fail("unsupported-chart-family-or-combination");
  const group = groups[0]!;
  const series = chartChildren(group, "ser").map((element) => {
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
    return { element, index: idx, order };
  });
  if (
    new Set(series.map((item) => item.index)).size !== series.length ||
    new Set(series.map((item) => item.order)).size !== series.length
  ) {
    fail("invalid-series-identity");
  }
  series.sort((left, right) => left.order - right.order);
  return series;
}

function readSeriesNameDom(series: XmlElement): {
  mode: "none" | "direct" | "ref" | "unsupported";
  tx?: XmlElement;
  v?: XmlElement;
  ref?: XmlElement;
} {
  const tx = chartChild(series, "tx");
  if (!tx) return { mode: "none" };
  const directV = chartChild(tx, "v");
  if (directV) return { mode: "direct", tx, v: directV };
  const refs = chartChildren(tx, "strRef");
  if (refs.length === 1) return { mode: "ref", tx, ref: refs[0]! };
  return { mode: "unsupported", tx };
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

function validateChartDataDom(
  kind: ChartKind,
  seriesDom: SeriesDom[],
  patches: SeriesPatch[],
  pointCount: number,
): {
  values: CacheBinding[];
  categories: Array<CacheBinding | undefined>;
  xValues: Array<CacheBinding | undefined>;
  names: Array<ReturnType<typeof readSeriesNameDom>>;
} {
  if (seriesDom.length !== patches.length) fail("series-count-mismatch");
  for (let i = 0; i < seriesDom.length; i += 1) {
    const dom = seriesDom[i]!;
    const patch = patches[i]!;
    if (
      dom.index !== patch.source.index ||
      dom.order !== patch.source.order ||
      dom.index !== patch.next.index ||
      dom.order !== patch.next.order
    ) {
      fail("series-identity-mismatch");
    }
  }
  const values = seriesDom.map((dom) =>
    cacheBindingForField(
      dom.element,
      kind === "scatterChart" ? "yVal" : "val",
      "value",
    ),
  );
  const categories = seriesDom.map((dom) => categoryBinding(dom.element));
  const xValues = seriesDom.map((dom) =>
    kind === "scatterChart"
      ? cacheBindingForField(dom.element, "xVal", "xValue")
      : undefined,
  );
  const names = seriesDom.map((dom) => readSeriesNameDom(dom.element));
  for (let i = 0; i < seriesDom.length; i += 1) {
    if (names[i]!.mode === "unsupported") fail("unsupported-series-name");
    const name = names[i]!;
    if (name.mode === "ref") {
      const binding = singleCacheSource(name.tx!, ["strRef"]);
      const bound = bindCache(binding);
      if (!bound.range || bound.range.cellCount !== 1) {
        fail("unsupported-series-name-formula");
      }
    }
    const sourceSeries = patches[i]!.source;
    const checkDataBinding = (
      binding: CacheBinding | undefined,
      cache: ChartCache<number> | ChartCache<string> | undefined,
      label: string,
    ): void => {
      if (!binding) return;
      if (
        binding.cache.localName === "numRef" ||
        binding.cache.localName === "numLit"
      ) {
        if (label === "category") fail("unsupported-category-cache");
      }
      if (binding.range) {
        if (
          binding.range.cellCount !== pointCount ||
          cacheSpan(cache) !== binding.range.cellCount
        ) {
          fail("unsupported-data-shape");
        }
      } else if (cacheSpan(cache) > pointCount) {
        fail("unsupported-data-shape");
      }
    };
    checkDataBinding(values[i], sourceSeries.values, "value");
    checkDataBinding(categories[i], sourceSeries.categories, "category");
    checkDataBinding(xValues[i], sourceSeries.xValues, "xValue");
  }
  return { values, categories, xValues, names };
}

function pendingWrites(
  source: EditorDocxSourcePackage,
  workbookPath: string | undefined,
  pending: PendingWorkbookWrites,
): Array<{ path: string; xml: string }> {
  if (pending.bySheet.size === 0) return [];
  if (!workbookPath) fail("missing-workbook");
  const workbookPart = Object.hasOwn(source.parts, workbookPath)
    ? source.parts[workbookPath]
    : undefined;
  if (
    !workbookPart ||
    workbookPart.kind !== "binary" ||
    workbookPart.encoding !== "base64"
  ) {
    fail("unsupported-workbook-part");
  }
  const read = readNativeWorkbook(workbookPart.data);
  if (read.kind !== "ok") fail(read.reason);
  const updates: Array<{ path: string; xml: string }> = [];
  for (const [sheetName, sheetWrites] of pending.bySheet) {
    const sheet = resolveWorkbookSheet(read.workbook, sheetName);
    if (!sheet) fail("missing-workbook-sheet");
    const patched = patchNativeWorkbookSheet(
      read.workbook,
      sheet.path,
      Array.from(sheetWrites.values()),
    );
    if (patched.kind !== "ok") fail(patched.reason);
    updates.push({ path: sheet.path, xml: patched.sheetXml });
  }
  updates.sort((left, right) => left.path.localeCompare(right.path));
  return updates;
}

function assertExclusiveWorkbook(
  source: EditorDocxSourcePackage,
  object: {
    ownerPath: string;
    ordinal: number;
    signature: string;
    workbookPath?: string;
  },
): void {
  if (!object.workbookPath) return;
  for (const other of inspectDocxOpaqueObjects(source).objects) {
    if (
      other.ownerPath === object.ownerPath &&
      other.ordinal === object.ordinal &&
      other.signature === object.signature
    ) {
      continue;
    }
    if (other.partPaths.includes(object.workbookPath)) {
      fail("shared-workbook");
    }
  }
}

/**
 * Re-derive one source-backed chart data update from the immutable source
 * package. Only existing series identities and point counts are accepted in
 * this slice; supported formula references update the chart cache and the
 * referenced workbook cells together. Styling and metadata remain untouched.
 */
export function planNativeChartDataEdit(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  nextModel: NativeChartModel,
): NativeChartDataEditResult {
  try {
    if (!source) fail("missing-source");
    const resolved = resolveNativeChartRun(source, run);
    if (resolved.kind !== "projected") fail(resolved.reason);
    const object = resolved.object;
    if (object.ownerPath !== source.mainDocumentPart) {
      fail("unsupported-chart-owner");
    }
    const sourceModel = object.chart;
    if (
      sourceModel.kind === "waterfallChart" ||
      sourceModel.kind === "funnelChart" ||
      sourceModel.kind === "histogramChart" ||
      sourceModel.kind === "paretoChart" ||
      sourceModel.kind === "boxWhiskerChart"
    ) {
      fail("chartex-data-edit-unsupported");
    }
    if (!sameChartMetadata(sourceModel, nextModel)) {
      fail("unsupported-chart-metadata-change");
    }
    const sourcePointCount = modelPointCount(sourceModel);
    const nextPointCount = modelPointCount(nextModel);
    if (sourcePointCount !== nextPointCount) fail("unsupported-data-shape");
    const patches = compareSeries(sourceModel, nextModel, sourcePointCount);
    if (!patches) fail("unsupported-data-shape");
    const anyChanged = patches.some(
      (patch) =>
        patch.nameChanged ||
        patch.valuesChanged ||
        patch.categoriesChanged ||
        patch.xValuesChanged,
    );
    if (!anyChanged) return { kind: "unchanged" };

    const chartPart = source.parts[object.chartPath];
    if (
      !chartPart ||
      chartPart.kind !== "xml" ||
      chartPart.encoding !== "utf8"
    ) {
      fail("unsupported-chart-part");
    }
    const document = parseChartXml(chartPart.data);
    const root = document.documentElement as unknown as XmlElement;
    if (root.namespaceURI !== C || root.localName !== "chartSpace") {
      fail("not-chart-space");
    }
    const seriesDom = parseSeriesDom(root);
    const bindings = validateChartDataDom(
      sourceModel.kind,
      seriesDom,
      patches,
      sourcePointCount,
    );
    const writes: PendingWorkbookWrites = { bySheet: new Map() };

    for (let i = 0; i < seriesDom.length; i += 1) {
      const dom = seriesDom[i]!.element;
      const patch = patches[i]!;
      const nameBinding = bindings.names[i]!;
      if (patch.nameChanged) {
        const nextName = patch.next.name ?? "";
        if (nameBinding.mode === "direct" && nameBinding.v) {
          setChartText(document, nameBinding.v, nextName);
        } else if (nameBinding.mode === "ref" && nameBinding.ref) {
          const cache = singleCacheSource(nameBinding.tx!, ["strRef"]);
          const bound = bindCache(cache);
          if (!bound.range || bound.range.cellCount !== 1) {
            fail("unsupported-series-name-formula");
          }
          recordWrites(writes, bound.range, [
            nextName === ""
              ? { kind: "blank" }
              : { kind: "string", value: nextName },
          ]);
          rewriteCache(
            document,
            bound.cache.cacheNode,
            "string",
            nextName === "" ? [] : [{ index: 0, value: nextName }],
            1,
          );
        } else if (nameBinding.mode === "none" && nextName !== "") {
          const tx = createChartElement(document, "tx");
          const v = createChartElement(document, "v");
          setChartText(document, v, nextName);
          tx.appendChild(v);
          insertChartChildInOrder(document, dom, tx, [
            "spPr",
            "invertIfNegative",
            "pictureOptions",
            "dPt",
            "dLbls",
            "trendline",
            "errBars",
            "cat",
            "val",
            "xVal",
            "yVal",
            "shape",
            "extLst",
          ]);
        } else if (nameBinding.mode === "none" && nextName === "") {
          // Nothing to change.
        } else {
          fail("unsupported-series-name");
        }
      }

      if (patch.categoriesChanged) {
        const nextCache =
          patch.next.categories ??
          ({
            count: sourcePointCount,
            points: [],
          } satisfies ChartCache<string>);
        const points = stringPoints(nextCache, sourcePointCount);
        const count = nextCache.count ?? sourcePointCount;
        const binding = bindings.categories[i];
        if (!binding) {
          const cat = createChartElement(document, "cat");
          const lit = createChartElement(document, "strLit");
          rewriteCache(document, lit, "string", points, count);
          cat.appendChild(lit);
          insertChartChildInOrder(document, dom, cat, [
            "val",
            "xVal",
            "yVal",
            "shape",
            "extLst",
          ]);
        } else {
          if (
            binding.cache.localName !== "strRef" &&
            binding.cache.localName !== "strLit"
          ) {
            fail("unsupported-category-cache");
          }
          if (binding.cache.localName === "strRef") {
            recordWrites(
              writes,
              binding.range,
              cellWritesForStrings(nextCache, sourcePointCount),
            );
          }
          rewriteCache(
            document,
            binding.cache.cacheNode,
            "string",
            points,
            count,
          );
        }
      }

      if (patch.xValuesChanged) {
        const nextCache =
          patch.next.xValues ??
          ({
            count: sourcePointCount,
            points: [],
          } satisfies ChartCache<number>);
        const points = numberPoints(nextCache, sourcePointCount);
        const count = nextCache.count ?? sourcePointCount;
        const binding = bindings.xValues[i];
        if (!binding) fail("missing-series-xValue");
        if (binding.cache.localName === "numRef") {
          recordWrites(
            writes,
            binding.range,
            cellWritesForNumbers(nextCache, sourcePointCount),
          );
        }
        rewriteCache(
          document,
          binding.cache.cacheNode,
          "number",
          points,
          count,
        );
      }

      if (patch.valuesChanged) {
        const nextCache = patch.next.values;
        const points = numberPoints(nextCache, sourcePointCount);
        const count = nextCache.count ?? sourcePointCount;
        const binding = bindings.values[i];
        if (!binding) fail("missing-series-values");
        if (binding.cache.localName === "numRef") {
          recordWrites(
            writes,
            binding.range,
            cellWritesForNumbers(nextCache, sourcePointCount),
          );
        }
        rewriteCache(
          document,
          binding.cache.cacheNode,
          "number",
          points,
          count,
        );
      }
    }

    if (writes.bySheet.size > 0) {
      assertExclusiveWorkbook(source, {
        ownerPath: object.ownerPath,
        ordinal: object.ordinal,
        signature: run.signature,
        ...(object.workbookPath ? { workbookPath: object.workbookPath } : {}),
      });
    }
    const sheetUpdates = pendingWrites(source, object.workbookPath, writes);
    const chartXml = new XMLSerializer().serializeToString(document);
    const parsed = parseNativeChart(chartXml);
    if (
      parsed.kind !== "projected" ||
      parsed.chart.kind !== sourceModel.kind ||
      !sameChartMetadata(sourceModel, parsed.chart) ||
      !sameProjectedData(parsed.chart, nextModel, sourcePointCount)
    ) {
      fail("chart-reprojection-failed");
    }
    return {
      kind: "planned",
      plan: {
        original: {
          ownerPath: object.ownerPath,
          ordinal: object.ordinal,
          signature: run.signature,
        },
        chartPath: object.chartPath,
        chartXml,
        ...(object.workbookPath ? { workbookPath: object.workbookPath } : {}),
        sheetUpdates,
      },
    };
  } catch (error) {
    return {
      kind: "unsupported",
      reason: error instanceof Error ? error.message : "chart-data-edit-failed",
    };
  }
}

/**
 * Preflight whether a source-backed chart's references can be safely edited
 * across its chart XML and workbook. Used by eligibility checks so unsupported
 * formulas fail before the editor opens or commits.
 */
export function inspectNativeChartDataSourceSupport(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
): { kind: "supported" } | { kind: "unsupported"; reason: string } {
  try {
    if (!source) fail("missing-source");
    const resolved = resolveNativeChartRun(source, run);
    if (resolved.kind !== "projected") fail(resolved.reason);
    const object = resolved.object;
    if (object.ownerPath !== source.mainDocumentPart) {
      fail("unsupported-chart-owner");
    }
    if (
      object.chart.kind === "waterfallChart" ||
      object.chart.kind === "funnelChart" ||
      object.chart.kind === "histogramChart" ||
      object.chart.kind === "paretoChart" ||
      object.chart.kind === "boxWhiskerChart"
    ) {
      fail("chartex-data-edit-unsupported");
    }
    const chartPart = source.parts[object.chartPath];
    if (
      !chartPart ||
      chartPart.kind !== "xml" ||
      chartPart.encoding !== "utf8"
    ) {
      fail("unsupported-chart-part");
    }
    const document = parseChartXml(chartPart.data);
    const root = document.documentElement as unknown as XmlElement;
    if (root.namespaceURI !== C || root.localName !== "chartSpace") {
      fail("not-chart-space");
    }
    const seriesDom = parseSeriesDom(root);
    const sourceModel = object.chart;
    if (seriesDom.length !== sourceModel.series.length) {
      fail("series-count-mismatch");
    }
    for (let i = 0; i < seriesDom.length; i += 1) {
      if (
        seriesDom[i]!.index !== sourceModel.series[i]!.index ||
        seriesDom[i]!.order !== sourceModel.series[i]!.order
      ) {
        fail("series-identity-mismatch");
      }
    }
    const pointCount = modelPointCount(sourceModel);
    // Validate all existing references, even unchanged ones, so an unsupported
    // formula cannot be silently preserved while the editor claims support.
    let references = 0;
    const checkRef = (
      cache: CacheSource,
      modelCache: ChartCache<number> | ChartCache<string> | undefined,
      label: "value" | "category" | "xValue" | "name",
    ): void => {
      if (cache.localName === "strLit" || cache.localName === "numLit") {
        if (label === "category" && cache.localName === "numLit") {
          fail("unsupported-category-cache");
        }
        if (label !== "name" && cacheSpan(modelCache) > pointCount) {
          fail("unsupported-data-shape");
        }
        return;
      }
      const bound = bindCache(cache);
      if (!bound.range) fail("unsupported-formula");
      if (label === "name") {
        if (bound.range.cellCount !== 1) {
          fail("unsupported-series-name-formula");
        }
      } else {
        if (
          bound.range.cellCount !== pointCount ||
          cacheSpan(modelCache) !== bound.range.cellCount
        ) {
          fail("unsupported-data-shape");
        }
      }
      references += 1;
    };
    for (let i = 0; i < seriesDom.length; i += 1) {
      const element = seriesDom[i]!.element;
      const seriesModel = sourceModel.series[i]!;
      const valueField = chartChild(
        element,
        sourceModel.kind === "scatterChart" ? "yVal" : "val",
      );
      if (!valueField) fail("missing-series-values");
      const valueCache = singleCacheSource(valueField, ["numRef", "numLit"]);
      checkRef(valueCache, seriesModel.values, "value");
      const xField =
        sourceModel.kind === "scatterChart"
          ? chartChild(element, "xVal")
          : undefined;
      if (sourceModel.kind === "scatterChart") {
        if (!xField) fail("missing-series-xValue");
        checkRef(
          singleCacheSource(xField, ["numRef", "numLit"]),
          seriesModel.xValues,
          "xValue",
        );
      }
      const cat = chartChild(element, "cat");
      if (cat) {
        const categoryCache = singleCacheSource(cat, [
          "strRef",
          "strLit",
          "numRef",
          "numLit",
        ]);
        if (
          categoryCache.localName === "numRef" ||
          categoryCache.localName === "numLit"
        ) {
          fail("unsupported-category-cache");
        }
        checkRef(categoryCache, seriesModel.categories, "category");
      }
      const name = readSeriesNameDom(element);
      if (name.mode === "unsupported") fail("unsupported-series-name");
      if (name.mode === "ref") {
        const cache = singleCacheSource(name.tx!, ["strRef"]);
        checkRef(cache, undefined, "name");
      }
    }
    if (references > 0) {
      if (!object.workbookPath) fail("missing-workbook");
      assertExclusiveWorkbook(source, {
        ownerPath: object.ownerPath,
        ordinal: object.ordinal,
        signature: run.signature,
        workbookPath: object.workbookPath,
      });
      const workbookPart = source.parts[object.workbookPath];
      if (
        !workbookPart ||
        workbookPart.kind !== "binary" ||
        workbookPart.encoding !== "base64"
      ) {
        fail("unsupported-workbook-part");
      }
      const read = readNativeWorkbook(workbookPart.data);
      if (read.kind !== "ok") fail(read.reason);
      // Re-use the sheet patch path with blank writes strictly as a validator:
      // any formula cell or malformed sheet fails closed; the returned XML is
      // discarded and the source remains immutable.
      const checked = new Set<string>();
      const collect = (field: XmlElement): void => {
        const sourceNode = children(field).find(
          (node) => node.namespaceURI === C,
        )!;
        const local = sourceNode.localName ?? "";
        if (local !== "numRef" && local !== "strRef") return;
        const formula = (chartChild(sourceNode, "f")?.textContent ?? "").trim();
        const range = parseChartFormula(formula);
        if (!range) fail("unsupported-formula");
        const sheet = resolveWorkbookSheet(read.workbook, range.sheetName);
        if (!sheet) fail("missing-workbook-sheet");
        const key =
          sheet.path +
          ":" +
          range
            .cells()
            .map((cell) => `${cell.row}:${cell.col}`)
            .join(",");
        if (checked.has(key)) return;
        checked.add(key);
        const writes: SheetCellWrite[] = range
          .cells()
          .map((cell) => ({ ...cell, value: { kind: "blank" as const } }));
        const patched = patchNativeWorkbookSheet(
          read.workbook,
          sheet.path,
          writes,
        );
        if (patched.kind !== "ok") fail(patched.reason);
      };
      for (const element of seriesDom.map((item) => item.element)) {
        const valueField = chartChild(
          element,
          object.chart.kind === "scatterChart" ? "yVal" : "val",
        )!;
        collect(valueField);
        const xField = chartChild(element, "xVal");
        if (xField) collect(xField);
        const cat = chartChild(element, "cat");
        if (cat) collect(cat);
        const name = readSeriesNameDom(element);
        if (name.mode === "ref" && name.tx) collect(name.tx);
      }
    }
    return { kind: "supported" };
  } catch (error) {
    return {
      kind: "unsupported",
      reason:
        error instanceof Error ? error.message : "chart-data-inspection-failed",
    };
  }
}
