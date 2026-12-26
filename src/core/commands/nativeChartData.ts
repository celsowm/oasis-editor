import {
  applyNativeChartPreset,
  type NativeChartPresetRef,
} from "@/core/nativeChartPresets.js";
import type {
  ChartCache,
  ChartDataLabelModel,
  ChartKind,
  ChartPoint,
  ChartSeriesModel,
  NativeChartModel,
  NativeChartStyleConfig,
} from "@/ooxml/word/nativeChartModel.js";
export type { NativeChartModel, NativeChartStyleConfig };
import {
  isValidValueAxisScale,
  type NativeChartValueAxisScale,
  DEFAULT_NATIVE_CHART_AXIS_IDS,
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
  SUPPORTED_KINDS,
} from "@/ooxml/word/nativeChartModel.js";
import type {
  EditorDocument,
  EditorNativeChartDataDraft,
  EditorNativeChartDataDraftSeries,
  EditorOpaqueRunData,
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getActiveZone,
  getParagraphs,
  getRunNativeChart,
} from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { normalizeSelection } from "@/core/selection.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "./selectedObjectRun.js";
import {
  inspectNativeChartDataSourceSupport,
  planNativeChartDataEdit,
} from "@/ooxml/word/nativeChartDataEdit.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";

/** Bound accepted by the ChartML parser/serializer for `c:idx`/`c:order`. */
const MAX_SERIES_INDEX = 0xffffffff;

/**
 * Editable data draft for one chart. Series keep their original `index`/`order`
 * identities across edits so adding/removing rows never renumbers or rewrites
 * unrelated series caches.
 */
export type NativeChartDataDraftSeries = EditorNativeChartDataDraftSeries;
export type NativeChartDataDraft = EditorNativeChartDataDraft;

export interface NativeChartDataParseOptions {
  /** Permit editing cached data for source-backed formulas with supported refs. */
  allowSourceFormulas?: boolean;
  /** Preserve the source model's exact series/point shape for workbook safety. */
  lockShape?: boolean;
}

export type NativeChartDataErrorCode =
  | "kind-mismatch"
  | "no-series"
  | "too-many-series"
  | "no-points"
  | "too-many-points"
  | "invalid-series-identity"
  | "duplicate-series-index"
  | "duplicate-series-order"
  | "invalid-number"
  | "invalid-shape"
  | "unsupported-formula";

export interface NativeChartDataError {
  code: NativeChartDataErrorCode;
  field: "series" | "name" | "value" | "category" | "xValue";
  seriesPosition?: number;
  seriesIndex?: number;
  pointIndex?: number;
}

export type NativeChartDataParseResult =
  | { ok: true; model: NativeChartModel }
  | { ok: false; errors: NativeChartDataError[] };

const NUMERIC_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function cacheSpan<T>(cache: ChartCache<T> | undefined): number {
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

function pointValue<T>(
  cache: ChartCache<T> | undefined,
  index: number,
): T | null | undefined {
  return cache?.points.find((point) => point.index === index)?.value;
}

function numberText(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(Object.is(value, -0) ? 0 : value)
    : "";
}

function categoryText(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Build a lossless editable draft from a projected/authored chart model. */
export function createNativeChartDataDraft(
  model: NativeChartModel,
): NativeChartDataDraft {
  const scatter = model.kind === "scatterChart";
  let pointCount = 1;
  for (const series of model.series) {
    pointCount = Math.max(
      pointCount,
      cacheSpan(series.values),
      cacheSpan(series.categories),
      cacheSpan(series.xValues),
    );
  }
  pointCount = Math.max(1, Math.min(NATIVE_CHART_MAX_POINTS, pointCount));
  return {
    kind: model.kind,
    pointCount,
    series: model.series.map((series): NativeChartDataDraftSeries => {
      const values = Array.from({ length: pointCount }, (_, index): string =>
        numberText(pointValue(series.values, index)),
      );
      if (scatter) {
        return {
          index: series.index,
          order: series.order,
          name: series.name ?? "",
          values,
          xValues: Array.from({ length: pointCount }, (_, index): string =>
            numberText(pointValue(series.xValues, index)),
          ),
        };
      }
      return {
        index: series.index,
        order: series.order,
        name: series.name ?? "",
        values,
        categories: Array.from({ length: pointCount }, (_, index): string =>
          categoryText(pointValue(series.categories, index)),
        ),
      };
    }),
  };
}

function parseDraftNumber(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!NUMERIC_PATTERN.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return undefined;
  return Object.is(parsed, -0) ? 0 : parsed;
}

function hasFormula(series: ChartSeriesModel): boolean {
  return Boolean(
    series.values.formula ||
    series.categories?.formula ||
    series.xValues?.formula,
  );
}

function buildNumberCache(
  values: readonly (number | null)[],
): ChartCache<number> {
  const points: ChartPoint<number>[] = [];
  values.forEach((value, index): void => {
    if (value !== null) points.push({ index, value });
  });
  return { count: values.length, points };
}

function buildStringCache(values: readonly string[]): ChartCache<string> {
  const points: ChartPoint<string>[] = [];
  values.forEach((value, index): void => {
    if (value !== "") points.push({ index, value });
  });
  return { count: values.length, points };
}

function seriesIdentity(series: { index: number; order: number }): string {
  return `${series.index}:${series.order}`;
}

/**
 * Validate a chart-data draft against its immutable source model and rebuild a
 * new model. Existing series retain their identities and non-data metadata;
 * invalid drafts return structured errors and never partially apply.
 */
export function parseNativeChartDataDraft(
  model: NativeChartModel,
  draft: NativeChartDataDraft,
  options: NativeChartDataParseOptions = {},
): NativeChartDataParseResult {
  const errors: NativeChartDataError[] = [];
  if (draft.kind !== model.kind) {
    errors.push({ code: "kind-mismatch", field: "series" });
  }
  if (!Number.isInteger(draft.pointCount) || draft.pointCount < 1) {
    errors.push({ code: "no-points", field: "series" });
  } else if (draft.pointCount > NATIVE_CHART_MAX_POINTS) {
    errors.push({ code: "too-many-points", field: "series" });
  }
  if (draft.series.length === 0) {
    errors.push({ code: "no-series", field: "series" });
  } else if (draft.series.length > NATIVE_CHART_MAX_SERIES) {
    errors.push({ code: "too-many-series", field: "series" });
  }
  if (options.lockShape) {
    let modelPointCount = 1;
    for (const series of model.series) {
      modelPointCount = Math.max(
        modelPointCount,
        cacheSpan(series.values),
        cacheSpan(series.categories),
        cacheSpan(series.xValues),
      );
    }
    const shapeMatches =
      draft.pointCount === modelPointCount &&
      draft.series.length === model.series.length &&
      draft.series.every(
        (entry, position): boolean =>
          entry.index === model.series[position]?.index &&
          entry.order === model.series[position]?.order,
      );
    if (!shapeMatches) {
      errors.push({ code: "invalid-shape", field: "series" });
    }
  }
  const scatter = draft.kind === "scatterChart";
  const seenIndexes = new Set<number>();
  const seenOrders = new Set<number>();
  const originals = new Map<string, ChartSeriesModel>();
  for (const series of model.series) {
    originals.set(seriesIdentity(series), series);
  }

  const pointCount = draft.pointCount;
  const series: ChartSeriesModel[] = [];
  draft.series.forEach((entry, position): void => {
    let identityValid = true;
    if (
      !Number.isSafeInteger(entry.index) ||
      entry.index < 0 ||
      entry.index > MAX_SERIES_INDEX ||
      !Number.isSafeInteger(entry.order) ||
      entry.order < 0 ||
      entry.order > MAX_SERIES_INDEX
    ) {
      identityValid = false;
      errors.push({
        code: "invalid-series-identity",
        field: "series",
        seriesPosition: position,
        seriesIndex: entry.index,
      });
    }
    if (identityValid) {
      if (seenIndexes.has(entry.index)) {
        errors.push({
          code: "duplicate-series-index",
          field: "series",
          seriesPosition: position,
          seriesIndex: entry.index,
        });
      }
      if (seenOrders.has(entry.order)) {
        errors.push({
          code: "duplicate-series-order",
          field: "series",
          seriesPosition: position,
          seriesIndex: entry.index,
        });
      }
      seenIndexes.add(entry.index);
      seenOrders.add(entry.order);
    }

    const original = originals.get(seriesIdentity(entry));
    if (original && hasFormula(original) && !options.allowSourceFormulas) {
      errors.push({
        code: "unsupported-formula",
        field: "series",
        seriesPosition: position,
        seriesIndex: entry.index,
      });
    }

    const shapeValid =
      entry.values.length === pointCount &&
      (scatter
        ? Array.isArray(entry.xValues) && entry.xValues.length === pointCount
        : entry.categories === undefined ||
          entry.categories.length === pointCount);
    if (!shapeValid) {
      errors.push({
        code: "invalid-shape",
        field: "series",
        seriesPosition: position,
        seriesIndex: entry.index,
      });
    }

    const values: (number | null)[] = [];
    for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
      const parsed = parseDraftNumber(entry.values[pointIndex] ?? "");
      if (parsed === undefined) {
        errors.push({
          code: "invalid-number",
          field: "value",
          seriesPosition: position,
          seriesIndex: entry.index,
          pointIndex,
        });
        values.push(null);
      } else {
        values.push(parsed);
      }
    }

    let xValues: (number | null)[] | undefined;
    if (scatter) {
      xValues = [];
      const source = entry.xValues ?? [];
      for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
        const parsed = parseDraftNumber(source[pointIndex] ?? "");
        if (parsed === undefined) {
          errors.push({
            code: "invalid-number",
            field: "xValue",
            seriesPosition: position,
            seriesIndex: entry.index,
            pointIndex,
          });
          xValues.push(null);
        } else {
          xValues.push(parsed);
        }
      }
    }

    const categoryValues = scatter
      ? undefined
      : Array.from(
          { length: pointCount },
          (_, index): string => entry.categories?.[index] ?? "",
        );

    if (!identityValid) return;

    // Only materialize a cache when the source had one or the draft actually
    // supplies data for it, so an unchanged Apply stays byte-for-byte a no-op
    // and never introduces an empty categories/xValues cache.
    const emitCategories =
      !scatter &&
      categoryValues !== undefined &&
      (Boolean(original?.categories) ||
        categoryValues.some((value): boolean => value !== ""));
    const emitXValues =
      scatter &&
      xValues !== undefined &&
      (Boolean(original?.xValues) ||
        xValues.some((value): boolean => value !== null));
    const name = entry.name;
    const rebuilt: ChartSeriesModel = {
      index: entry.index,
      order: entry.order,
      ...(name !== "" || original?.name === "" ? { name } : {}),
      ...(original?.formatCode ? { formatCode: original.formatCode } : {}),
      values: buildNumberCache(values),
      ...(emitCategories
        ? { categories: buildStringCache(categoryValues ?? []) }
        : {}),
      ...(emitXValues ? { xValues: buildNumberCache(xValues ?? []) } : {}),
    };
    series.push(rebuilt);
  });

  if (errors.length > 0) return { ok: false, errors };
  const rest: Omit<NativeChartModel, "series"> & {
    series?: ChartSeriesModel[];
  } = {
    ...model,
    axisIds: [...model.axisIds],
  };
  delete rest.series;
  return {
    ok: true,
    model: {
      ...rest,
      kind: draft.kind,
      series,
    } as NativeChartModel,
  };
}

function cloneSeriesEntry(
  series: NativeChartDataDraftSeries,
): NativeChartDataDraftSeries {
  return {
    ...series,
    values: [...series.values],
    ...(series.categories ? { categories: [...series.categories] } : {}),
    ...(series.xValues ? { xValues: [...series.xValues] } : {}),
  };
}

function nextSeriesIdentity(series: readonly NativeChartDataDraftSeries[]): {
  index: number;
  order: number;
} | null {
  let maxIndex = -1;
  let maxOrder = -1;
  for (const entry of series) {
    if (Number.isSafeInteger(entry.index) && entry.index > maxIndex) {
      maxIndex = entry.index;
    }
    if (Number.isSafeInteger(entry.order) && entry.order > maxOrder) {
      maxOrder = entry.order;
    }
  }
  const index = maxIndex + 1;
  const order = maxOrder + 1;
  if (
    index > MAX_SERIES_INDEX ||
    order > MAX_SERIES_INDEX ||
    !Number.isSafeInteger(index) ||
    !Number.isSafeInteger(order)
  ) {
    return null;
  }
  return { index, order };
}

/** Immutable draft mutators used by the chart data editor. */
export function setNativeChartDataSeriesName(
  draft: NativeChartDataDraft,
  seriesPosition: number,
  name: string,
): NativeChartDataDraft {
  const target = draft.series[seriesPosition];
  if (!target) return draft;
  const series = draft.series.map(
    (entry, position): NativeChartDataDraftSeries =>
      position === seriesPosition ? { ...entry, name } : entry,
  );
  return { ...draft, series };
}

export function setNativeChartDataCategory(
  draft: NativeChartDataDraft,
  pointIndex: number,
  label: string,
): NativeChartDataDraft {
  if (
    draft.kind === "scatterChart" ||
    pointIndex < 0 ||
    pointIndex >= draft.pointCount
  ) {
    return draft;
  }
  const series = draft.series.map((entry): NativeChartDataDraftSeries => {
    const categories = entry.categories
      ? [...entry.categories]
      : Array.from({ length: draft.pointCount }, (): string => "");
    while (categories.length < draft.pointCount) categories.push("");
    categories[pointIndex] = label;
    return { ...entry, categories };
  });
  return { ...draft, series };
}

export function setNativeChartDataValue(
  draft: NativeChartDataDraft,
  seriesPosition: number,
  pointIndex: number,
  value: string,
): NativeChartDataDraft {
  const target = draft.series[seriesPosition];
  if (!target || pointIndex < 0 || pointIndex >= draft.pointCount) return draft;
  const values = [...target.values];
  values[pointIndex] = value;
  const series = draft.series.map(
    (entry, position): NativeChartDataDraftSeries =>
      position === seriesPosition ? { ...entry, values } : entry,
  );
  return { ...draft, series };
}

export function setNativeChartDataXValue(
  draft: NativeChartDataDraft,
  seriesPosition: number,
  pointIndex: number,
  value: string,
): NativeChartDataDraft {
  const target = draft.series[seriesPosition];
  if (
    draft.kind !== "scatterChart" ||
    !target ||
    pointIndex < 0 ||
    pointIndex >= draft.pointCount
  ) {
    return draft;
  }
  const xValues = target.xValues
    ? [...target.xValues]
    : Array.from({ length: draft.pointCount }, (): string => "");
  while (xValues.length < draft.pointCount) xValues.push("");
  xValues[pointIndex] = value;
  const series = draft.series.map(
    (entry, position): NativeChartDataDraftSeries =>
      position === seriesPosition ? { ...entry, xValues } : entry,
  );
  return { ...draft, series };
}

export function addNativeChartDataSeries(
  draft: NativeChartDataDraft,
): NativeChartDataDraft {
  if (draft.series.length >= NATIVE_CHART_MAX_SERIES) return draft;
  const identity = nextSeriesIdentity(draft.series);
  if (!identity) return draft;
  const first = draft.series[0];
  const scatter = draft.kind === "scatterChart";
  const entry: NativeChartDataDraftSeries = {
    ...identity,
    name: `Series ${identity.index + 1}`,
    values: Array.from({ length: draft.pointCount }, (): string => ""),
    ...(scatter
      ? {
          xValues: first?.xValues
            ? [...first.xValues]
            : Array.from({ length: draft.pointCount }, (_, index): string =>
                String(index + 1),
              ),
        }
      : {
          categories: first?.categories
            ? [...first.categories]
            : Array.from({ length: draft.pointCount }, (): string => ""),
        }),
  };
  // Defensive length normalization in case a caller hand-built a draft.
  if (entry.categories && entry.categories.length !== draft.pointCount) {
    entry.categories = Array.from(
      { length: draft.pointCount },
      (_, index): string => entry.categories?.[index] ?? "",
    );
  }
  if (entry.xValues && entry.xValues.length !== draft.pointCount) {
    entry.xValues = Array.from(
      { length: draft.pointCount },
      (_, index): string => entry.xValues?.[index] ?? String(index + 1),
    );
  }
  return { ...draft, series: [...draft.series, entry] };
}

export function removeNativeChartDataSeries(
  draft: NativeChartDataDraft,
  seriesPosition: number,
): NativeChartDataDraft {
  if (draft.series.length <= 1) return draft;
  if (!draft.series[seriesPosition]) return draft;
  return {
    ...draft,
    series: draft.series
      .filter((_, position): boolean => position !== seriesPosition)
      .map(cloneSeriesEntry),
  };
}

export function addNativeChartDataPoint(
  draft: NativeChartDataDraft,
): NativeChartDataDraft {
  if (draft.pointCount >= NATIVE_CHART_MAX_POINTS) return draft;
  const scatter = draft.kind === "scatterChart";
  const nextPointIndex = draft.pointCount;
  const series = draft.series.map((entry): NativeChartDataDraftSeries => {
    const next = cloneSeriesEntry(entry);
    next.values = [...next.values, ""];
    if (scatter) {
      next.xValues = [
        ...(next.xValues ??
          Array.from({ length: nextPointIndex }, (_, index): string =>
            String(index + 1),
          )),
        String(nextPointIndex + 1),
      ];
    } else {
      next.categories = [
        ...(next.categories ??
          Array.from({ length: nextPointIndex }, (): string => "")),
        `Category ${nextPointIndex + 1}`,
      ];
    }
    return next;
  });
  return { ...draft, pointCount: nextPointIndex + 1, series };
}

export function removeNativeChartDataPoint(
  draft: NativeChartDataDraft,
  pointIndex: number,
): NativeChartDataDraft {
  if (draft.pointCount <= 1) return draft;
  if (
    !Number.isInteger(pointIndex) ||
    pointIndex < 0 ||
    pointIndex >= draft.pointCount
  ) {
    return draft;
  }
  const series = draft.series.map((entry): NativeChartDataDraftSeries => {
    const next = cloneSeriesEntry(entry);
    next.values = next.values.filter(
      (_, index): boolean => index !== pointIndex,
    );
    if (next.categories) {
      next.categories = next.categories.filter(
        (_, index): boolean => index !== pointIndex,
      );
    }
    if (next.xValues) {
      next.xValues = next.xValues.filter(
        (_, index): boolean => index !== pointIndex,
      );
    }
    return next;
  });
  return { ...draft, pointCount: draft.pointCount - 1, series };
}

export function chartDataDraftsEqual(
  left: NativeChartDataDraft,
  right: NativeChartDataDraft,
): boolean {
  if (
    left.kind !== right.kind ||
    left.pointCount !== right.pointCount ||
    left.series.length !== right.series.length
  ) {
    return false;
  }
  for (let i = 0; i < left.series.length; i += 1) {
    const a = left.series[i]!;
    const b = right.series[i]!;
    if (a.index !== b.index || a.order !== b.order || a.name !== b.name) {
      return false;
    }
    if (
      a.values.length !== b.values.length ||
      a.values.some((value, index): boolean => value !== b.values[index])
    ) {
      return false;
    }
    if (
      (a.categories?.length ?? -1) !== (b.categories?.length ?? -1) ||
      (a.categories ?? []).some(
        (value, index): boolean => value !== b.categories?.[index],
      )
    ) {
      return false;
    }
    if (
      (a.xValues?.length ?? -1) !== (b.xValues?.length ?? -1) ||
      (a.xValues ?? []).some(
        (value, index): boolean => value !== b.xValues?.[index],
      )
    ) {
      return false;
    }
  }
  return true;
}

function numberCacheEqual(
  left: ChartCache<number>,
  right: ChartCache<number>,
): boolean {
  if ((left.count ?? 0) !== (right.count ?? 0)) return false;
  if (Boolean(left.formula) !== Boolean(right.formula)) return false;
  if (left.points.length !== right.points.length) return false;
  for (let i = 0; i < left.points.length; i += 1) {
    const a = left.points[i]!;
    const b = right.points[i]!;
    if (a.index !== b.index || a.value !== b.value) return false;
  }
  return true;
}

function stringCacheEqual(
  left: ChartCache<string> | undefined,
  right: ChartCache<string> | undefined,
): boolean {
  if (!left || !right) return left === right;
  if ((left.count ?? 0) !== (right.count ?? 0)) return false;
  if (Boolean(left.formula) !== Boolean(right.formula)) return false;
  if (left.points.length !== right.points.length) return false;
  for (let i = 0; i < left.points.length; i += 1) {
    const a = left.points[i]!;
    const b = right.points[i]!;
    if (a.index !== b.index || a.value !== b.value) return false;
  }
  return true;
}

/** Data-equality guard so an unchanged Apply never creates phantom history. */
export function nativeChartDataModelEqual(
  left: NativeChartModel,
  right: NativeChartModel,
): boolean {
  if (left.kind !== right.kind || left.series.length !== right.series.length) {
    return false;
  }
  for (let i = 0; i < left.series.length; i += 1) {
    const a = left.series[i]!;
    const b = right.series[i]!;
    if (
      a.index !== b.index ||
      a.order !== b.order ||
      (a.name ?? "") !== (b.name ?? "") ||
      a.formatCode !== b.formatCode ||
      a.seriesColor !== b.seriesColor ||
      a.trendline?.kind !== b.trendline?.kind ||
      a.errorBars?.value !== b.errorBars?.value ||
      !numberCacheEqual(a.values, b.values) ||
      !stringCacheEqual(a.categories, b.categories) ||
      !numberCacheEqual(
        a.xValues ?? { points: [] },
        b.xValues ?? { points: [] },
      )
    ) {
      return false;
    }
  }
  if (
    left.title !== right.title ||
    left.direction !== right.direction ||
    left.grouping !== right.grouping ||
    left.legendPosition !== right.legendPosition ||
    left.externalDataRelationshipId !== right.externalDataRelationshipId ||
    left.numberFormat !== right.numberFormat ||
    left.firstSliceAngle !== right.firstSliceAngle ||
    left.holeSize !== right.holeSize ||
    left.varyColors !== right.varyColors ||
    left.scatterStyle !== right.scatterStyle ||
    left.valueAxisScale?.min !== right.valueAxisScale?.min ||
    left.valueAxisScale?.max !== right.valueAxisScale?.max ||
    left.valueAxisScale?.majorUnit !== right.valueAxisScale?.majorUnit ||
    left.valueAxisScale?.logBase !== right.valueAxisScale?.logBase ||
    !nativeChartStyleEqual(left.style, right.style) ||
    !nativeChartDataLabelsEqual(left.dataLabels, right.dataLabels) ||
    left.axisIds.length !== right.axisIds.length ||
    !left.axisIds.every((id, index) => id === right.axisIds[index])
  ) {
    return false;
  }
  return true;
}

function nativeChartStyleEqual(
  left: NativeChartStyleConfig | undefined,
  right: NativeChartStyleConfig | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  if (
    left.chartStyle !== right.chartStyle ||
    left.useThemeColors !== right.useThemeColors ||
    left.useThemeFonts !== right.useThemeFonts ||
    left.areaFill !== right.areaFill ||
    left.seriesColors?.length !== right.seriesColors?.length
  ) {
    return false;
  }
  if (
    left.seriesColors &&
    right.seriesColors &&
    !left.seriesColors.every(
      (value, index): boolean => value === right.seriesColors?.[index],
    )
  ) {
    return false;
  }
  return (
    nativeChartTitleStyleEqual(left.title, right.title) &&
    nativeChartLegendStyleEqual(left.legend, right.legend) &&
    nativeChartAxesStyleEqual(left.axes, right.axes) &&
    nativeChartGridlinesEqual(left.gridlines, right.gridlines)
  );
}

function nativeChartTitleStyleEqual(
  left: { visible?: boolean; text?: string } | undefined,
  right: { visible?: boolean; text?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.text === right.text;
}

function nativeChartLegendStyleEqual(
  left: { visible?: boolean; position?: string } | undefined,
  right: { visible?: boolean; position?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.position === right.position;
}

function nativeChartAxesStyleEqual(
  left:
    | {
        category?: { visible?: boolean; title?: string };
        value?: { visible?: boolean; title?: string };
      }
    | undefined,
  right:
    | {
        category?: { visible?: boolean; title?: string };
        value?: { visible?: boolean; title?: string };
      }
    | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    nativeChartAxisPartEqual(left.category, right.category) &&
    nativeChartAxisPartEqual(left.value, right.value)
  );
}

function nativeChartAxisPartEqual(
  left: { visible?: boolean; title?: string } | undefined,
  right: { visible?: boolean; title?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.title === right.title;
}

function nativeChartGridlinesEqual(
  left: { visible?: boolean } | undefined,
  right: { visible?: boolean } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible;
}

function nativeChartDataLabelsEqual(
  left: ChartDataLabelModel | undefined,
  right: ChartDataLabelModel | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    left.showValue === right.showValue &&
    left.position === right.position &&
    left.formatCode === right.formatCode
  );
}

/**
 * The authored chart run selected as a single object replacement range.
 * Source-backed opaque charts are resolved separately through the immutable
 * source package.
 */
export function getSelectedAuthoredNativeChart(
  state: EditorState,
): SelectedObjectRun | null {
  return getSelectedObjectRun(
    state,
    (run): boolean => run.kind === "nativeChart",
  );
}

export interface SelectedNativeChartData {
  model: NativeChartModel;
  sourceBacked: boolean;
}

function cloneNativeChartDataDraft(
  draft: NativeChartDataDraft,
): NativeChartDataDraft {
  return {
    kind: draft.kind,
    pointCount: draft.pointCount,
    series: draft.series.map(cloneSeriesEntry),
  };
}

function getSelectedSourceBackedNativeChart(
  state: EditorState,
): SelectedObjectRun | null {
  if (
    !state.document.sourcePackage ||
    state.trackChangesEnabled ||
    state.document.nativeSmartArtTextIntent ||
    state.document.nativeChartResizeIntent ||
    state.document.nativeChartAnchorIntent ||
    state.document.opaqueRelocationIntent ||
    state.document.opaqueDeletionIntents?.length
  ) {
    return null;
  }
  const selected = getSelectedObjectRun(
    state,
    (run): boolean =>
      run.kind === "opaque" &&
      run.opaque.objectKind === "chart" &&
      run.opaque.placement === "inline",
  );
  if (
    !selected ||
    selected.run.kind !== "opaque" ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length
  ) {
    return null;
  }
  const intent = state.document.nativeChartDataIntent;
  if (
    intent &&
    (intent.signature !== selected.run.opaque.signature ||
      intent.paragraphId !== selected.paragraph.id ||
      intent.runId !== selected.run.id)
  ) {
    return null;
  }
  const support = inspectNativeChartDataSourceSupport(
    state.document.sourcePackage,
    selected.run.opaque,
  );
  return support.kind === "supported" ? selected : null;
}

function baseEditable(state: EditorState): boolean {
  if (getActiveZone(state) !== "main") return false;
  if (isDocumentTextLocked(state) || fieldSelectionProtected(state)) {
    return false;
  }
  return !state.document.settings?.documentProtection?.enforcement;
}

/**
 * Resolve the selected chart's current editable model from either authored
 * run data or the immutable source package. Returns null when the selection is
 * not a uniquely resolvable, editable chart.
 */
export function getSelectedNativeChartData(
  state: EditorState,
): SelectedNativeChartData | null {
  if (!baseEditable(state)) return null;
  const authored = getSelectedAuthoredNativeChart(state);
  if (authored) {
    if (authored.run.revision || authored.run.sdtWrappers?.length) return null;
    const chart = getRunNativeChart(authored.run);
    return chart ? { model: chart.model, sourceBacked: false } : null;
  }
  const sourceSelected = getSelectedSourceBackedNativeChart(state);
  if (!sourceSelected || sourceSelected.run.kind !== "opaque") return null;
  const resolved = resolveNativeChartRun(
    state.document.sourcePackage,
    sourceSelected.run.opaque,
  );
  return resolved.kind === "projected"
    ? { model: resolved.object.chart, sourceBacked: true }
    : null;
}

/**
 * Whether the current selection can open or apply edits to a native chart,
 * authored or source-backed with supported chart/workbook references.
 */
export function canEditSelectedNativeChartData(state: EditorState): boolean {
  return getSelectedNativeChartData(state) !== null;
}

/**
 * Preview effective chart data for a source-backed opaque run, overlaying a
 * pending data intent without mutating the source package. Used by canvas and
 * PDF painting so an applied edit is visible before DOCX export.
 */
export function resolveNativeChartPreviewModel(
  document: EditorDocument,
  paragraphId: string,
  run: EditorOpaqueRunData,
): NativeChartModel | undefined {
  const resolved = resolveNativeChartRun(document.sourcePackage, run);
  if (resolved.kind !== "projected") return undefined;
  const intent = document.nativeChartDataIntent;
  if (
    intent &&
    intent.signature === run.signature &&
    intent.ownerPath === resolved.object.ownerPath &&
    intent.paragraphId === paragraphId
  ) {
    const parsed = parseNativeChartDataDraft(
      resolved.object.chart,
      intent.draft,
      { allowSourceFormulas: true, lockShape: true },
    );
    if (parsed.ok) return parsed.model;
  }
  return resolved.object.chart;
}

/**
 * Atomically replace the selected chart's cached model from a data draft.
 * Authored charts update the run in place. Source-backed charts only stage a
 * validated intent against the immutable source package; DOCX export
 * re-derives and applies chart cache and workbook cell updates together.
 * Invalid drafts, unchanged data and ineligible selections return the
 * identical state object so transaction history never records a no-op.
 */
export function updateSelectedNativeChartData(
  state: EditorState,
  draft: NativeChartDataDraft,
): EditorState {
  if (!baseEditable(state)) return state;
  const selected = getSelectedAuthoredNativeChart(state);
  if (selected) {
    if (selected.run.revision || selected.run.sdtWrappers?.length) return state;
    const chart = getRunNativeChart(selected.run);
    if (!chart) return state;
    const parsed = parseNativeChartDataDraft(chart.model, draft);
    if (!parsed.ok) return state;
    if (nativeChartDataModelEqual(chart.model, parsed.model)) return state;
    return replaceAuthoredChartModel(state, selected, parsed.model);
  }

  const sourceSelected = getSelectedSourceBackedNativeChart(state);
  if (!sourceSelected || sourceSelected.run.kind !== "opaque") return state;
  const source = state.document.sourcePackage;
  const resolved = resolveNativeChartRun(source, sourceSelected.run.opaque);
  if (!source || resolved.kind !== "projected") return state;
  const parsed = parseNativeChartDataDraft(resolved.object.chart, draft, {
    allowSourceFormulas: true,
    lockShape: true,
  });
  if (!parsed.ok) return state;
  const plan = planNativeChartDataEdit(
    source,
    sourceSelected.run.opaque,
    parsed.model,
  );
  if (plan.kind === "unchanged") {
    if (!state.document.nativeChartDataIntent) return state;
    const { nativeChartDataIntent: _removed, ...document } = state.document;
    return { ...state, document };
  }
  if (plan.kind !== "planned") return state;
  const nextDraft = cloneNativeChartDataDraft(draft);
  const prior = state.document.nativeChartDataIntent;
  if (
    prior &&
    prior.signature === plan.plan.original.signature &&
    prior.ownerPath === plan.plan.original.ownerPath &&
    prior.ordinal === plan.plan.original.ordinal &&
    prior.paragraphId === sourceSelected.paragraph.id &&
    prior.runId === sourceSelected.run.id &&
    chartDataDraftsEqual(prior.draft, nextDraft)
  ) {
    return state;
  }
  return {
    ...state,
    document: {
      ...state.document,
      nativeChartDataIntent: {
        ...plan.plan.original,
        paragraphId: sourceSelected.paragraph.id,
        runId: sourceSelected.run.id,
        draft: nextDraft,
      },
    },
  };
}

/**
 * Options for updating an authored chart's model-level properties (title,
 * legend, axes, style, chart type, etc.). Only fields present in the payload
 * are changed; absent fields are preserved.
 */
export interface UpdateNativeChartPropertiesOptions {
  kind?: ChartKind;
  title?: string | null;
  direction?: "bar" | "col" | null;
  grouping?: string | null;
  legendPosition?: string | null;
  numberFormat?: string | null;
  dataLabels?: ChartDataLabelModel | null;
  firstSliceAngle?: number | null;
  holeSize?: number | null;
  varyColors?: boolean | null;
  scatterStyle?: string | null;
  style?: NativeChartStyleConfig | null;
  valueAxisScale?: NativeChartValueAxisScale | null;
  /** Chart-area fill (#RRGGBB) or null to clear. */
  areaFill?: string | null;
  /** Direct colour (#RRGGBB) for one series by series index; null clears. */
  seriesColor?: { series: number; color: string | null };
  /** Symmetric fixed-value error bars on one series; value null clears. */
  errorBars?: { series: number; value: number | null };
  /** Toggle a linear trendline on one series (by series index). */
  trendline?: { series: number; enabled: boolean };
}

/**
 * Determines whether a chart-type conversion is supported for the given
 * source and target kinds. Supported families can convert between cartesian
 * kinds (bar/line/area) and between radial kinds (pie/doughnut). Scatter is
 * isolated. Converting between cartesian and radial resets kind-incompatible
 * metadata.
 */
function canConvertChartKind(from: ChartKind, to: ChartKind): boolean {
  const cartesian = new Set(["barChart", "lineChart", "areaChart"]);
  const radial = new Set(["pieChart", "doughnutChart"]);
  if (from === to) return true;
  if (cartesian.has(from) && cartesian.has(to)) return true;
  if (radial.has(from) && radial.has(to)) return true;
  return false;
}

/**
 * Normalizes a model when changing chart type, preserving series data and
 * dropping kind-incompatible metadata.
 */
function convertChartModel(
  model: NativeChartModel,
  nextKind: ChartKind,
): NativeChartModel {
  const cartesian = new Set(["barChart", "lineChart", "areaChart"]);
  const radial = new Set(["pieChart", "doughnutChart"]);
  const isCartesian = cartesian.has(nextKind);
  const isRadial = radial.has(nextKind);
  const isScatter = nextKind === "scatterChart";

  const next: NativeChartModel = {
    kind: nextKind,
    axisIds: isRadial || isScatter ? [] : [...DEFAULT_NATIVE_CHART_AXIS_IDS],
    series: model.series.map((series): ChartSeriesModel => {
      const nextSeries: ChartSeriesModel = {
        index: series.index,
        order: series.order,
        ...(series.name ? { name: series.name } : {}),
        values: { ...series.values },
      };
      if (!isScatter && series.categories) {
        nextSeries.categories = { ...series.categories };
      }
      if (isScatter && series.xValues) {
        nextSeries.xValues = { ...series.xValues };
      }
      if (series.formatCode) nextSeries.formatCode = series.formatCode;
      if (series.seriesColor) nextSeries.seriesColor = series.seriesColor;
      if (series.errorBars && nextKind !== "scatterChart" && !isRadial)
        nextSeries.errorBars = { ...series.errorBars };
      if (series.trendline && nextKind !== "scatterChart" && !isRadial)
        nextSeries.trendline = { ...series.trendline };
      return nextSeries;
    }),
  };

  if (model.title) next.title = model.title;
  if (isCartesian) {
    if (model.direction) next.direction = model.direction;
    if (model.grouping) next.grouping = model.grouping;
  }
  if (isRadial || isScatter) {
    if (model.varyColors !== undefined) next.varyColors = model.varyColors;
  }
  if (isRadial) {
    if (model.firstSliceAngle !== undefined)
      next.firstSliceAngle = model.firstSliceAngle;
    if (model.holeSize !== undefined && nextKind === "doughnutChart")
      next.holeSize = model.holeSize;
  }
  if (isScatter && model.scatterStyle) {
    next.scatterStyle = model.scatterStyle;
  }
  if (model.numberFormat) next.numberFormat = model.numberFormat;
  if (model.dataLabels) next.dataLabels = { ...model.dataLabels };
  if (model.style) next.style = { ...model.style };
  if (model.valueAxisScale) next.valueAxisScale = { ...model.valueAxisScale };
  return next;
}

/**
 * Atomically updates an authored chart's model-level properties (title,
 * legend, axes, style, chart type). Returns the identical state object when
 * the selection is ineligible, the chart is source-backed, the payload is
 * empty, or the resulting model equals the current one.
 */
export function updateSelectedNativeChartProperties(
  state: EditorState,
  options: UpdateNativeChartPropertiesOptions,
): EditorState {
  if (!baseEditable(state)) return state;
  const selected = getSelectedAuthoredNativeChart(state);
  if (!selected) return state;
  if (selected.run.revision || selected.run.sdtWrappers?.length) return state;
  const chart = getRunNativeChart(selected.run);
  if (!chart) return state;

  const hasChange =
    options.kind !== undefined ||
    options.title !== undefined ||
    options.direction !== undefined ||
    options.grouping !== undefined ||
    options.legendPosition !== undefined ||
    options.numberFormat !== undefined ||
    options.dataLabels !== undefined ||
    options.firstSliceAngle !== undefined ||
    options.holeSize !== undefined ||
    options.varyColors !== undefined ||
    options.scatterStyle !== undefined ||
    options.style !== undefined ||
    options.valueAxisScale !== undefined ||
    options.trendline !== undefined ||
    options.areaFill !== undefined ||
    options.errorBars !== undefined ||
    options.seriesColor !== undefined;
  if (!hasChange) return state;
  if (options.seriesColor) {
    const { series: target, color } = options.seriesColor;
    if (!chart.model.series.some((s) => s.index === target)) return state;
    if (color !== null && !/^#[0-9A-Fa-f]{6}$/.test(color)) return state;
  }
  if (options.errorBars) {
    const target = chart.model.series.find(
      (s) => s.index === options.errorBars!.series,
    );
    const v = options.errorBars.value;
    const family =
      chart.model.kind === "barChart" || chart.model.kind === "lineChart";
    const stacked =
      chart.model.grouping === "stacked" ||
      chart.model.grouping === "percentStacked";
    if (!target || !family || stacked) return state;
    if (v !== null && !(Number.isFinite(v) && v > 0)) return state;
  }
  if (
    typeof options.areaFill === "string" &&
    !/^#[0-9A-Fa-f]{6}$/.test(options.areaFill)
  )
    return state;
  if (
    options.style?.areaFill !== undefined &&
    !/^#[0-9A-Fa-f]{6}$/.test(options.style.areaFill)
  )
    return state;
  if (options.trendline) {
    const target = chart.model.series.find(
      (s) => s.index === options.trendline!.series,
    );
    const family =
      chart.model.kind === "barChart" || chart.model.kind === "lineChart";
    const stacked =
      chart.model.grouping === "stacked" ||
      chart.model.grouping === "percentStacked";
    if (!target || !family || stacked) return state;
  }
  if (options.valueAxisScale && !isValidValueAxisScale(options.valueAxisScale))
    return state;
  if (options.valueAxisScale?.logBase !== undefined) {
    const nonPositive = chart.model.series.some((series) =>
      series.values.points.some((p) => p.value !== null && !(p.value > 0)),
    );
    if (nonPositive) return state;
  }

  const nextKind =
    options.kind && SUPPORTED_KINDS.has(options.kind)
      ? options.kind
      : chart.model.kind;
  if (
    nextKind !== chart.model.kind &&
    !canConvertChartKind(chart.model.kind, nextKind)
  ) {
    return state;
  }
  let next: NativeChartModel;
  if (nextKind !== chart.model.kind) {
    next = convertChartModel(chart.model, nextKind);
  } else {
    next = { ...chart.model };
  }
  if (options.title !== undefined) {
    if (options.title === null) delete next.title;
    else next.title = options.title;
  }
  if (options.direction !== undefined) {
    if (options.direction === null) delete next.direction;
    else next.direction = options.direction;
  }
  if (options.grouping !== undefined) {
    if (options.grouping === null) delete next.grouping;
    else next.grouping = options.grouping;
  }
  if (options.legendPosition !== undefined) {
    if (options.legendPosition === null) delete next.legendPosition;
    else next.legendPosition = options.legendPosition;
  }
  if (options.numberFormat !== undefined) {
    if (options.numberFormat === null) delete next.numberFormat;
    else next.numberFormat = options.numberFormat;
  }
  if (options.dataLabels !== undefined) {
    if (options.dataLabels === null) delete next.dataLabels;
    else next.dataLabels = { ...options.dataLabels };
  }
  if (options.firstSliceAngle !== undefined) {
    if (options.firstSliceAngle === null) delete next.firstSliceAngle;
    else next.firstSliceAngle = options.firstSliceAngle;
  }
  if (options.holeSize !== undefined) {
    if (options.holeSize === null) delete next.holeSize;
    else next.holeSize = options.holeSize;
  }
  if (options.varyColors !== undefined) {
    if (options.varyColors === null) delete next.varyColors;
    else next.varyColors = options.varyColors;
  }
  if (options.scatterStyle !== undefined) {
    if (options.scatterStyle === null) delete next.scatterStyle;
    else next.scatterStyle = options.scatterStyle;
  }
  if (options.style !== undefined) {
    if (options.style === null) delete next.style;
    else next.style = { ...options.style };
  }

  if (options.areaFill !== undefined) {
    const style = { ...(next.style ?? {}) };
    if (options.areaFill === null) delete style.areaFill;
    else style.areaFill = options.areaFill.toUpperCase().replace(/^#/, "#");
    if (Object.keys(style).length) next.style = style;
    else delete next.style;
  }
  if (options.seriesColor) {
    const { series: seriesIndex, color } = options.seriesColor;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { seriesColor: _drop, ...rest } = s;
      return color === null
        ? rest
        : { ...rest, seriesColor: color.toUpperCase() };
    });
  }
  if (options.errorBars) {
    const { series: seriesIndex, value } = options.errorBars;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { errorBars: _drop, ...rest } = s;
      return value === null
        ? rest
        : { ...rest, errorBars: { kind: "fixedVal" as const, value } };
    });
  }
  if (options.trendline) {
    const { series: seriesIndex, enabled } = options.trendline;
    next.series = next.series.map((s) => {
      if (s.index !== seriesIndex) return s;
      const { trendline: _drop, ...rest } = s;
      return enabled
        ? { ...rest, trendline: { kind: "linear" as const } }
        : rest;
    });
  }
  if (options.valueAxisScale !== undefined) {
    if (options.valueAxisScale === null) delete next.valueAxisScale;
    else next.valueAxisScale = { ...options.valueAxisScale };
  }

  if (nativeChartDataModelEqual(chart.model, next)) return state;
  return replaceAuthoredChartModel(state, selected, next);
}

/**
 * Atomically replace the selected authored chart's model. Returns the same
 * state when the selection is ineligible or the model is unchanged.
 */
export function replaceAuthoredChartModel(
  state: EditorState,
  selected: SelectedObjectRun,
  model: NativeChartModel,
): EditorState {
  const { paragraphIndex, run: targetRun } = selected;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }
      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun =>
          run.id === targetRun.id && run.kind === "nativeChart"
            ? {
                ...run,
                nativeChart: { ...run.nativeChart, model },
              }
            : cloneRun(run),
        ),
      };
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}

/**
 * Apply one design preset (palette, style or quick layout) to the selected
 * authored chart as a single atomic model replacement, so it is one history
 * entry. Returns the same state when ineligible, unknown or unchanged.
 */
export function applySelectedNativeChartPreset(
  state: EditorState,
  ref: NativeChartPresetRef,
): EditorState {
  if (!baseEditable(state)) return state;
  const selected = getSelectedAuthoredNativeChart(state);
  if (!selected) return state;
  if (selected.run.revision || selected.run.sdtWrappers?.length) return state;
  const chart = getRunNativeChart(selected.run);
  if (!chart) return state;
  const next = applyNativeChartPreset(chart.model, ref);
  if (!next || nativeChartDataModelEqual(chart.model, next)) return state;
  return replaceAuthoredChartModel(state, selected, next);
}
