import type { Document as XmlDocument } from "@xmldom/xmldom";
import type { ChartCache, ChartPoint } from "./nativeChartModel.js";
import type { CellWriteValue } from "./nativeChartWorkbook.js";
import {
  cachePointValue,
  normalizedNumber,
  normalizedString,
  type SeriesPatch,
} from "./nativeChartDataComparison.js";
import {
  createChartElement,
  insertChartChildInOrder,
  setChartText,
  rewriteCache,
} from "./nativeChartDataXml.js";
import {
  recordWrites,
  type PendingWorkbookWrites,
} from "./nativeChartDataWorkbook.js";
import type { SeriesBinding, CacheBinding } from "./nativeChartDataBindings.js";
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

function updateName(
  document: XmlDocument,
  binding: SeriesBinding,
  nextName: string,
  writes: PendingWorkbookWrites,
): void {
  const name = binding.name;
  if (name.mode === "direct") {
    setChartText(document, name.v, nextName);
  } else if (name.mode === "ref") {
    recordWrites(writes, name.range, [
      nextName === "" ? { kind: "blank" } : { kind: "string", value: nextName },
    ]);
    rewriteCache(
      document,
      name.cacheNode,
      "string",
      nextName === "" ? [] : [{ index: 0, value: nextName }],
      1,
    );
  } else if (nextName !== "") {
    const tx = createChartElement(document, "tx");
    const v = createChartElement(document, "v");
    setChartText(document, v, nextName);
    tx.appendChild(v);
    insertChartChildInOrder(document, binding.element, tx, [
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
  }
}

function updateNumbers(
  document: XmlDocument,
  binding: CacheBinding,
  cache: ChartCache<number>,
  pointCount: number,
  writes: PendingWorkbookWrites,
): void {
  if (binding.range)
    recordWrites(
      writes,
      binding.range,
      cellWritesForNumbers(cache, pointCount),
    );
  rewriteCache(
    document,
    binding.cache.cacheNode,
    "number",
    numberPoints(cache, pointCount),
    cache.count ?? pointCount,
  );
}

export function updateSeries(
  document: XmlDocument,
  binding: SeriesBinding,
  patch: SeriesPatch,
  pointCount: number,
  writes: PendingWorkbookWrites,
): void {
  if (patch.nameChanged)
    updateName(document, binding, patch.next.name ?? "", writes);
  if (patch.categoriesChanged) {
    const cache = patch.next.categories ?? { count: pointCount, points: [] };
    let target = binding.categories?.cache.cacheNode;
    if (!target) {
      const cat = createChartElement(document, "cat");
      target = createChartElement(document, "strLit");
      cat.appendChild(target);
      insertChartChildInOrder(document, binding.element, cat, [
        "val",
        "xVal",
        "yVal",
        "shape",
        "extLst",
      ]);
    }
    if (binding.categories?.range)
      recordWrites(
        writes,
        binding.categories.range,
        cellWritesForStrings(cache, pointCount),
      );
    rewriteCache(
      document,
      target,
      "string",
      stringPoints(cache, pointCount),
      cache.count ?? pointCount,
    );
  }
  if (patch.xValuesChanged) {
    updateNumbers(
      document,
      binding.xValues!,
      patch.next.xValues ?? { count: pointCount, points: [] },
      pointCount,
      writes,
    );
  }
  if (patch.valuesChanged)
    updateNumbers(
      document,
      binding.values,
      patch.next.values,
      pointCount,
      writes,
    );
}
