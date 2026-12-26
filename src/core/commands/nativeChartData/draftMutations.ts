import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
} from "@/ooxml/word/nativeChartModel.js";
import { cloneSeriesEntry, nextSeriesIdentity } from "./draftPrimitives.js";
import type {
  NativeChartDataDraft,
  NativeChartDataDraftSeries,
} from "./types.js";

export function cloneNativeChartDataDraft(
  draft: NativeChartDataDraft,
): NativeChartDataDraft {
  return {
    kind: draft.kind,
    pointCount: draft.pointCount,
    series: draft.series.map(cloneSeriesEntry),
  };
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
