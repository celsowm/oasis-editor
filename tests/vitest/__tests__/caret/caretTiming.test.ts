import { describe, expect, it } from "vitest";
import {
  CARET_BLINK_FULL_PERIOD_MS,
  CARET_BLINK_HALF_PERIOD_MS,
  CARET_FADE_MS,
  CARET_GLIDE_MS,
  caretBarsEqual,
  clampUnit,
  easeCaret,
  interpolateCaretBar,
  isGlideCause,
} from "@/ui/caret/caretTiming.js";

describe("caret timing primitives (CARET-05)", () => {
  it("uses Wordcraft's reference durations", () => {
    expect(CARET_GLIDE_MS).toBe(100);
    expect(CARET_FADE_MS).toBe(100);
    expect(CARET_BLINK_HALF_PERIOD_MS).toBe(530);
    expect(CARET_BLINK_FULL_PERIOD_MS).toBe(1060);
  });

  it("eases cubic-bezier(0,0,0,1) with exact endpoints and midpoint", () => {
    expect(easeCaret(0)).toBe(0);
    expect(easeCaret(1)).toBe(1);
    expect(easeCaret(0.5)).toBeCloseTo(0.8899, 4);
  });

  it("clamps or completes invalid/unsafe elapsed fractions", () => {
    expect(clampUnit(-3)).toBe(0);
    expect(clampUnit(4)).toBe(1);
    expect(easeCaret(Number.NaN)).toBe(1);
    expect(easeCaret(Number.POSITIVE_INFINITY)).toBe(1);
    // Non-finite input resolves to completed motion, including -Infinity.
    expect(easeCaret(-Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("interpolates both endpoints of a slanted caret bar", () => {
    const from = { start: { x: 0, y: 0 }, end: { x: 0, y: 16 } };
    const to = { start: { x: 100, y: 8 }, end: { x: 100, y: 24 } };
    expect(interpolateCaretBar(from, to, 0)).toEqual(from);
    expect(interpolateCaretBar(from, to, 1)).toEqual(to);
    const half = interpolateCaretBar(from, to, 0.5);
    expect(half.start.x).toBe(50);
    expect(half.start.y).toBe(4);
    expect(half.end.x).toBe(50);
    expect(half.end.y).toBe(20);
  });

  it("compares bars structurally and classifies glide causes", () => {
    const bar = { start: { x: 1, y: 2 }, end: { x: 1, y: 3 } };
    expect(caretBarsEqual(bar, { ...bar })).toBe(true);
    expect(
      caretBarsEqual(bar, { start: { x: 2, y: 2 }, end: { x: 1, y: 3 } }),
    ).toBe(false);
    expect(isGlideCause("keyboard")).toBe(true);
    expect(isGlideCause("typing")).toBe(true);
    expect(isGlideCause("pointer")).toBe(false);
    expect(isGlideCause("composition")).toBe(false);
    expect(isGlideCause("programmatic")).toBe(false);
  });
});
