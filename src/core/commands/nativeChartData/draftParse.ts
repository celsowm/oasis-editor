import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
} from "@/ooxml/word/nativeChartModel.js";
import type {
  ChartDataLabelModel,
  ChartSeriesModel,
} from "@/ooxml/word/nativeChartModel.js";
import {
  buildNumberCache,
  buildStringCache,
  cacheSpan,
  hasFormula,
  MAX_SERIES_INDEX,
  parseDraftNumber,
  seriesIdentity,
} from "./draftPrimitives.js";
import type {
  NativeChartDataDraft,
  NativeChartDataError,
  NativeChartDataParseOptions,
  NativeChartDataParseResult,
  NativeChartModel,
} from "./types.js";

function cloneDataLabels(labels: ChartDataLabelModel): ChartDataLabelModel {
  return { ...labels };
}

/**
 * Preserve non-data series presentation and combo-role metadata across an
 * edit. Data caches, names and identities are rebuilt from the draft.
 */
function seriesMetadata(
  original: ChartSeriesModel | undefined,
): Partial<ChartSeriesModel> {
  if (!original) return {};
  return {
    ...(original.plotAs !== undefined ? { plotAs: original.plotAs } : {}),
    ...(original.secondary !== undefined
      ? { secondary: original.secondary }
      : {}),
    ...(original.formatCode !== undefined
      ? { formatCode: original.formatCode }
      : {}),
    ...(original.seriesColor !== undefined
      ? { seriesColor: original.seriesColor }
      : {}),
    ...(original.seriesFillNone !== undefined
      ? { seriesFillNone: original.seriesFillNone }
      : {}),
    ...(original.seriesLineColor !== undefined
      ? { seriesLineColor: original.seriesLineColor }
      : {}),
    ...(original.seriesLineNone !== undefined
      ? { seriesLineNone: original.seriesLineNone }
      : {}),
    ...(original.seriesLineWidthPt !== undefined
      ? { seriesLineWidthPt: original.seriesLineWidthPt }
      : {}),
    ...(original.formatIndex !== undefined
      ? { formatIndex: original.formatIndex }
      : {}),
    ...(original.dataLabels
      ? { dataLabels: cloneDataLabels(original.dataLabels) }
      : {}),
    ...(original.boxWhisker ? { boxWhisker: { ...original.boxWhisker } } : {}),
    ...(original.trendline ? { trendline: { ...original.trendline } } : {}),
    ...(original.errorBars ? { errorBars: { ...original.errorBars } } : {}),
  };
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
      ...seriesMetadata(original),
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
