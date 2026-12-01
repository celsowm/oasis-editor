import { describe, expect, it } from "vitest";
import {
  hasInsertionMetrics,
  resolveCaretMetrics,
} from "@/ui/caret/caretMetrics.js";

describe("caret insertion metrics (CARET-02)", () => {
  it("uses producer baseline/ascent/descent verbatim", () => {
    const rect = {
      top: 100,
      height: 16,
      left: 42.5,
      baseline: 112.25,
      ascent: 12.25,
      descent: 3.75,
    };
    expect(hasInsertionMetrics(rect)).toBe(true);
    const metrics = resolveCaretMetrics(rect);
    expect(metrics.baseline).toBe(112.25);
    expect(metrics.bar).toEqual({
      start: { x: 42.5, y: 100 },
      end: { x: 42.5, y: 116 },
    });
  });

  it("falls back to font-size-derived metrics at 8, 11, 18 and 36 pt", () => {
    for (const fontSizePx of [8, 11, 18, 36]) {
      const metrics = resolveCaretMetrics(
        { top: 10, height: fontSizePx * 1.2, left: 5 },
        { fontSizePx },
      );
      expect(metrics.ascent).toBeCloseTo(0.8 * fontSizePx, 6);
      expect(metrics.descent).toBeCloseTo(0.2 * fontSizePx, 6);
      expect(metrics.bar.start.y).toBeCloseTo(10, 6);
      expect(metrics.bar.end.y).toBeCloseTo(10 + fontSizePx, 6);
    }
  });

  it("falls back to measured height when no font size is available", () => {
    const metrics = resolveCaretMetrics({
      top: 7,
      height: 20,
      left: 3,
    });
    expect(metrics.ascent).toBeCloseTo(16, 6);
    expect(metrics.descent).toBeCloseTo(4, 6);
    expect(metrics.height).toBeCloseTo(20, 6);
  });

  it("shifts the insertion baseline for raised and lowered text", () => {
    const rect = {
      top: 10,
      height: 12,
      left: 1,
      baseline: 20,
      ascent: 10,
      descent: 2,
    };
    const raised = resolveCaretMetrics(rect, { verticalAlign: "super" });
    const lowered = resolveCaretMetrics(rect, { verticalAlign: "sub" });
    expect(raised.baseline).toBeCloseTo(16.04, 6);
    expect(lowered.baseline).toBeCloseTo(23.96, 6);
  });

  it("guards non-finite, negative and zero geometry", () => {
    const cases = [
      { top: Number.NaN, height: Number.NaN, left: Number.NaN },
      { top: 0, height: -10, left: 0 },
      {
        top: 0,
        height: 16,
        left: 0,
        baseline: Number.POSITIVE_INFINITY,
        ascent: -4,
        descent: Number.NaN,
      },
      { top: 5, height: 0, left: 2 },
    ];
    for (const rect of cases) {
      const metrics = resolveCaretMetrics(rect, {}, 14);
      expect(Number.isFinite(metrics.bar.start.x)).toBe(true);
      expect(Number.isFinite(metrics.bar.start.y)).toBe(true);
      expect(Number.isFinite(metrics.bar.end.x)).toBe(true);
      expect(Number.isFinite(metrics.bar.end.y)).toBe(true);
      expect(metrics.height).toBeGreaterThan(0);
      expect(metrics.bar.end.y).toBeGreaterThan(metrics.bar.start.y);
    }
  });

  it("preserves fractional coordinates without snapping", () => {
    const metrics = resolveCaretMetrics({
      top: 12.25,
      height: 13.7,
      left: 48.125,
      baseline: 23.5,
      ascent: 11.25,
      descent: 2.45,
    });
    expect(metrics.bar.start.x).toBe(48.125);
    expect(metrics.bar.end.y).toBe(25.95);
  });
});
