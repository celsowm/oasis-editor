/**
 * Font-aware insertion metrics for caret geometry (CARET-02).
 *
 * Pure and DOM-free. The existing `CharRect` slot producer stays authoritative;
 * this module derives a caret bar from the metrics a producer can supply, with
 * explicit deterministic fallbacks and hard guards against invalid geometry.
 */
import type { CaretBar, CaretPoint } from "./caretTiming.js";

export interface TypographicRect {
  top: number;
  height: number;
  left: number;
  /** Page/content-space baseline; absent when the producer lacks metrics. */
  baseline?: number;
  ascent?: number;
  descent?: number;
}

export interface InsertionStyle {
  fontSizePx?: number;
  lineHeightPx?: number;
  /** Raised/lowered text shifts the insertion baseline. */
  verticalAlign?: "super" | "sub" | "baseline" | undefined;
}

export interface CaretMetrics {
  bar: CaretBar;
  baseline: number;
  ascent: number;
  descent: number;
  height: number;
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function positive(value: number | undefined, fallback: number): number {
  const n = finite(value, fallback);
  return n > 0 ? n : fallback;
}

/**
 * Derive a caret bar from a measured slot.
 *
 * - Producer-supplied baseline/ascent/descent win when all three are usable.
 * - Otherwise font size supplies the split (0.8 ascent / 0.2 descent).
 * - Otherwise the measured line height supplies it.
 * - Non-finite or non-positive inputs never escape: result is always drawable.
 */
export function resolveCaretMetrics(
  rect: TypographicRect,
  style: InsertionStyle = {},
  fallbackHeightPx = 16,
): CaretMetrics {
  const safeFallback = positive(fallbackHeightPx, 16);
  const height = positive(
    rect.height,
    positive(style.lineHeightPx, safeFallback),
  );
  const top = finite(rect.top, 0);
  const fontHeight = positive(style.fontSizePx, height);

  let ascent = positive(rect.ascent, Number.NaN);
  let descent = finite(rect.descent, Number.NaN);
  let baseline = finite(rect.baseline, Number.NaN);

  if (!Number.isFinite(ascent) || !Number.isFinite(descent) || descent < 0) {
    ascent = 0.8 * fontHeight;
    descent = 0.2 * fontHeight;
  }
  if (!Number.isFinite(baseline)) {
    baseline = top + ascent;
  }

  if (style.verticalAlign === "super") baseline -= 0.33 * fontHeight;
  if (style.verticalAlign === "sub") baseline += 0.33 * fontHeight;

  const start: CaretPoint = { x: finite(rect.left, 0), y: baseline - ascent };
  const end: CaretPoint = { x: start.x, y: baseline + descent };
  return {
    bar: { start, end },
    baseline,
    ascent,
    descent,
    height: Math.max(1, ascent + descent),
  };
}

/** True when a slot carries enough typographic data to avoid fallback metrics. */
export function hasInsertionMetrics(rect: TypographicRect): boolean {
  return (
    Number.isFinite(rect.baseline) &&
    Number.isFinite(rect.ascent) &&
    Number.isFinite(rect.descent) &&
    (rect.ascent ?? 0) > 0 &&
    (rect.descent ?? 0) >= 0
  );
}
