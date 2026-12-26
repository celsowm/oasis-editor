import type { NativeChartDataDraft } from "./types.js";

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
