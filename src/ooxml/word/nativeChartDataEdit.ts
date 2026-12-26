import {
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import { parseNativeChart, type NativeChartModel } from "./nativeChartModel.js";
import {
  resolveNativeChartRun,
  type ResolvedNativeChart,
} from "./nativeChartSource.js";
import { C, fail, parseChartXml } from "./nativeChartDataXml.js";
import {
  compareSeries,
  modelPointCount,
  sameChartMetadata,
  sameProjectedData,
} from "./nativeChartDataComparison.js";
import {
  bindChartSeries,
  type SeriesBinding,
} from "./nativeChartDataBindings.js";
import { updateSeries } from "./nativeChartDataSeries.js";
import {
  assertExclusiveWorkbook,
  pendingWrites,
  validateWorkbookRanges,
  type PendingWorkbookWrites,
} from "./nativeChartDataWorkbook.js";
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

function editableChart(
  source: EditorDocxSourcePackage,
  run: EditorOpaqueRunData,
): ResolvedNativeChart {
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

  return object;
}

function readChartSeries(
  source: EditorDocxSourcePackage,
  chartPath: string,
  model: NativeChartModel,
  pointCount: number,
): { document: XmlDocument; bindings: SeriesBinding[] } {
  const chartPart = source.parts[chartPath];
  if (!chartPart || chartPart.kind !== "xml" || chartPart.encoding !== "utf8") {
    fail("unsupported-chart-part");
  }
  const document = parseChartXml(chartPart.data);
  const root = document.documentElement as unknown as XmlElement;
  if (root.namespaceURI !== C || root.localName !== "chartSpace") {
    fail("not-chart-space");
  }

  return { document, bindings: bindChartSeries(root, model, pointCount) };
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

    const object = editableChart(source, run);
    const sourceModel = object.chart;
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

    const { document, bindings } = readChartSeries(
      source,
      object.chartPath,
      sourceModel,
      sourcePointCount,
    );
    const writes: PendingWorkbookWrites = { bySheet: new Map() };
    for (const [index, binding] of bindings.entries()) {
      updateSeries(
        document,
        binding,
        patches[index]!,
        sourcePointCount,
        writes,
      );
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

    const object = editableChart(source, run);
    const { bindings } = readChartSeries(
      source,
      object.chartPath,
      object.chart,
      modelPointCount(object.chart),
    );
    const ranges = bindings.flatMap(({ values, xValues, categories, name }) =>
      [
        values.range,
        xValues?.range,
        categories?.range,
        name.mode === "ref" ? name.range : undefined,
      ].filter((range) => range !== undefined),
    );
    if (ranges.length) {
      assertExclusiveWorkbook(source, {
        ownerPath: object.ownerPath,
        ordinal: object.ordinal,
        signature: run.signature,
        workbookPath: object.workbookPath,
      });
      validateWorkbookRanges(source, object.workbookPath, ranges);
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
