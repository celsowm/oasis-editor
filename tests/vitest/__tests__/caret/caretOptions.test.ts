import { describe, expect, it } from "vitest";
import { resolveCaretOptions } from "@/ui/caret/caretOptions.js";
import {
  CARET_BLINK_HALF_PERIOD_MS,
  CARET_FADE_MS,
  CARET_GLIDE_MS,
} from "@/ui/caret/caretTiming.js";

describe("caret preferences (CARET-09)", () => {
  it("uses reference defaults when nothing is supplied", () => {
    expect(resolveCaretOptions(undefined)).toEqual({
      animation: true,
      glideDurationMs: CARET_GLIDE_MS,
      fadeDurationMs: CARET_FADE_MS,
      blinkHalfPeriodMs: CARET_BLINK_HALF_PERIOD_MS,
      reducedMotion: false,
      nonBlinking: false,
      testMode: false,
    });
  });

  it("follows the system reduced-motion signal unless explicitly overridden", () => {
    expect(resolveCaretOptions(undefined, true).animation).toBe(false);
    expect(resolveCaretOptions({ reducedMotion: "off" }, true).animation).toBe(
      true,
    );
    expect(resolveCaretOptions({ animation: true }, true).animation).toBe(true);
  });

  it("keeps blinking under reduced motion but drops fades elsewhere", () => {
    const resolved = resolveCaretOptions(undefined, true);
    expect(resolved.reducedMotion).toBe(true);
    expect(resolved.nonBlinking).toBe(false);
  });

  it("gives test mode a steady visible caret and no glide", () => {
    const resolved = resolveCaretOptions({ testMode: true });
    expect(resolved.animation).toBe(false);
    expect(resolved.nonBlinking).toBe(true);
  });

  it("clamps invalid and hostile numeric values", () => {
    const resolved = resolveCaretOptions({
      glideDurationMs: Number.NaN,
      fadeDurationMs: -5,
      blinkHalfPeriodMs: Number.POSITIVE_INFINITY,
    });
    expect(resolved.glideDurationMs).toBe(CARET_GLIDE_MS);
    expect(resolved.fadeDurationMs).toBe(CARET_FADE_MS);
    expect(resolved.blinkHalfPeriodMs).toBe(CARET_BLINK_HALF_PERIOD_MS);
  });

  it("accepts custom valid durations", () => {
    const resolved = resolveCaretOptions({
      glideDurationMs: 40,
      fadeDurationMs: 60,
      blinkHalfPeriodMs: 700,
    });
    expect(resolved).toMatchObject({
      glideDurationMs: 40,
      fadeDurationMs: 60,
      blinkHalfPeriodMs: 700,
    });
  });
});
