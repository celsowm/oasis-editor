import { isValidValueAxisScale } from "@/ooxml/word/nativeChartModel.js";
import type {
  ChartCache,
  NativeChartValueAxisScale,
} from "@/ooxml/word/nativeChartModel.js";
import type { ChartBox } from "./types.js";

export const TAU = Math.PI * 2;

export interface LinearScale {
  position: (value: number) => number;
  ticks: { value: number; position: number }[];
  min: number;
  max: number;
}

export function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function extent<T>(cache: ChartCache<T> | undefined): number {
  let length = cache?.count ?? 0;
  for (const point of cache?.points ?? []) {
    if (!Number.isInteger(point.index) || point.index < 0) return Infinity;
    length = Math.max(length, point.index + 1);
  }
  return length;
}

export function indexed<T>(
  cache: ChartCache<T> | undefined,
): Map<number, T | null> {
  return new Map(cache?.points.map((point) => [point.index, point.value]));
}

/**
 * Logarithmic value axis. Every plotted value must be strictly positive;
 * otherwise the chart is not laid out rather than drawn inaccurately.
 */
function logScale(
  values: number[],
  horizontal: boolean,
  plot: ChartBox,
  fixed: NativeChartValueAxisScale,
): LinearScale | undefined {
  const base = fixed.logBase!;
  if (!values.length || values.some((v) => !(v > 0))) return undefined;
  const lg = (v: number): number => Math.log(v) / Math.log(base);
  const dataLo = Math.min(...values);
  const dataHi = Math.max(...values);
  const lo = fixed.min ?? base ** Math.floor(lg(dataLo) + 1e-9);
  let hi = fixed.max ?? base ** Math.ceil(lg(dataHi) - 1e-9);
  if (!(lo < hi)) hi = lo * base;
  const span = lg(hi) - lg(lo);
  if (!Number.isFinite(span) || span <= 0) return undefined;
  const position = (value: number): number => {
    const f = (lg(Math.max(value, Number.MIN_VALUE)) - lg(lo)) / span;
    return horizontal
      ? plot.x + f * plot.width
      : plot.y + (1 - f) * plot.height;
  };
  const ticks: number[] = [];
  for (
    let e = Math.ceil(lg(lo) - 1e-9);
    base ** e <= hi * (1 + 1e-9) && ticks.length < 64;
    e += 1
  )
    ticks.push(base ** e);
  return {
    position,
    ticks: ticks.map((value) => ({ value, position: position(value) })),
    min: lo,
    max: hi,
  };
}

/**
 * Normalize by the largest magnitude before computing the domain so opposite
 * finite extremes cannot overflow. `includeZero` keeps the zero baseline for
 * bar/area charts; scatter axes use their own data extent.
 */
export function linearScale(
  values: number[],
  horizontal: boolean,
  plot: ChartBox,
  includeZero: boolean,
  fixed?: NativeChartValueAxisScale,
): LinearScale | undefined {
  let magnitude = 0;
  for (const value of values) magnitude = Math.max(magnitude, Math.abs(value));
  if (magnitude === 0) magnitude = 1;
  let low = includeZero ? 0 : Infinity;
  let high = includeZero ? 0 : -Infinity;
  for (const value of values) {
    const normalized = value / magnitude;
    low = Math.min(low, normalized);
    high = Math.max(high, normalized);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return undefined;
  if (low === high) {
    if (low === 0) {
      high = 1;
    } else {
      low -= 1;
      high += 1;
    }
  }
  if (fixed?.logBase !== undefined && isValidValueAxisScale(fixed)) {
    return logScale(values, horizontal, plot, fixed);
  }
  if (fixed && isValidValueAxisScale(fixed)) {
    const lo = fixed.min ?? low * magnitude;
    const hi = fixed.max ?? high * magnitude;
    if (lo < hi) {
      low = lo / magnitude;
      high = hi / magnitude;
      if (fixed.majorUnit) {
        const unit = fixed.majorUnit;
        const count = Math.floor((hi - lo) / unit + 1e-9);
        const fixedPosition = (value: number): number => {
          const f = (value - lo) / (hi - lo);
          return horizontal
            ? plot.x + f * plot.width
            : plot.y + (1 - f) * plot.height;
        };
        const stepped = Array.from(
          { length: count + 1 },
          (_, i) => lo + i * unit,
        );
        return {
          position: fixedPosition,
          ticks: stepped.map((value) => ({
            value,
            position: fixedPosition(value),
          })),
          min: lo,
          max: hi,
        };
      }
    }
  }
  const position = (value: number): number => {
    const fraction = (value / magnitude - low) / (high - low);
    return horizontal
      ? plot.x + fraction * plot.width
      : plot.y + (1 - fraction) * plot.height;
  };
  const ticks = Array.from(
    { length: 5 },
    (_, i) => (low + ((high - low) * i) / 4) * magnitude,
  ).filter(Number.isFinite);
  return {
    position,
    ticks: ticks.map((value) => ({ value, position: position(value) })),
    min: low * magnitude,
    max: high * magnitude,
  };
}
