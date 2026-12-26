import { NATIVE_CHART_MAX_POINTS } from "@/ooxml/word/nativeChartModel.js";
import {
  cacheSpan,
  categoryText,
  numberText,
  pointValue,
} from "./draftPrimitives.js";
import type {
  NativeChartDataDraft,
  NativeChartDataDraftSeries,
  NativeChartModel,
} from "./types.js";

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
