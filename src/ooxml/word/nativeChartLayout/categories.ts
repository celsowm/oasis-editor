import {
  formatChartDate,
  isDateFormatCode,
} from "@/ooxml/word/nativeChartNumberFormat.js";
import type {
  ChartCache,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { indexed } from "./scales.js";

/** Category labels; numeric categories with a date code render as dates. */
export function categoryLabels(
  cache: ChartCache<string> | undefined,
): Map<number, string | null> {
  const map = indexed(cache);
  const code = cache?.formatCode;
  if (!code || !isDateFormatCode(code)) return map;
  for (const [index, value] of map) {
    if (value == null || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) continue;
    const text = formatChartDate(Number(value), code);
    if (text !== undefined) map.set(index, text);
  }
  return map;
}

export function categoryTexts(
  labels: Map<number, string | null>,
  count: number,
): string[] {
  return Array.from(
    { length: count },
    (_, index) => labels.get(index) ?? String(index + 1),
  );
}

/**
 * Category-axis centres. A date axis (line charts) spaces points by their
 * serial value over a one-day base unit; otherwise slots are even.
 */
export function categoryCenters(
  model: NativeChartModel,
  count: number,
  start: number,
  length: number,
): number[] {
  const even = (): number[] =>
    Array.from(
      { length: count },
      (_, index) => start + ((index + 0.5) * length) / count,
    );
  if (!model.dateAxis || model.kind !== "lineChart" || count < 2) return even();
  const cache = model.series[0]?.categories;
  const serials = Array.from({ length: count }, (_, index) => {
    const raw = indexed(cache).get(index);
    return raw != null && /^-?\d+(?:\.\d+)?$/.test(raw.trim())
      ? Math.floor(Number(raw))
      : undefined;
  });
  if (!serials.every((serial): serial is number => serial !== undefined))
    return even();
  const low = Math.min(...serials);
  const span = Math.max(...serials) - low + 1;
  return serials.map(
    (serial) => start + ((serial - low + 0.5) * length) / span,
  );
}
