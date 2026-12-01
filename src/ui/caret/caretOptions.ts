/**
 * Backward-compatible caret preferences (CARET-09). Pure and DOM-free:
 * consumers decide how to observe `prefers-reduced-motion` and pass the result
 * in. Omitted or invalid values always resolve to the documented defaults.
 */
import {
  CARET_BLINK_HALF_PERIOD_MS,
  CARET_FADE_MS,
  CARET_GLIDE_MS,
} from "./caretTiming.js";

export interface CaretMotionPreferences {
  /** Master switch for movement animation. Default: true. */
  animation?: boolean;
  /** Override the 100 ms glide duration. */
  glideDurationMs?: number;
  /** Override the 100 ms fade duration. */
  fadeDurationMs?: number;
  /** Override the 530 ms visible/hidden half-period. */
  blinkHalfPeriodMs?: number;
  /** Suppress the blink entirely (distinct from reduced motion). */
  nonBlinking?: boolean;
  /** true follows the OS signal; false forces motion on; "off" disables it. */
  reducedMotion?: boolean | "off";
  /** Deterministic override: no glide and a steady, visible caret. */
  testMode?: boolean;
}

export interface ResolvedCaretOptions {
  animation: boolean;
  glideDurationMs: number;
  fadeDurationMs: number;
  blinkHalfPeriodMs: number;
  reducedMotion: boolean;
  nonBlinking: boolean;
  testMode: boolean;
}

function finitePositive(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** Resolve partial/untrusted preferences into a safe, deterministic config. */
export function resolveCaretOptions(
  preferences: CaretMotionPreferences | undefined,
  systemReducedMotion = false,
): ResolvedCaretOptions {
  const pref = preferences ?? {};
  const testMode = pref.testMode === true;
  const prefersReduced =
    pref.reducedMotion === "off"
      ? false
      : typeof pref.reducedMotion === "boolean"
        ? pref.reducedMotion
        : systemReducedMotion === true;
  const animation =
    pref.animation === false ||
    testMode ||
    (prefersReduced && pref.animation !== true)
      ? false
      : true;
  return {
    animation,
    glideDurationMs: finitePositive(pref.glideDurationMs, CARET_GLIDE_MS),
    fadeDurationMs: finitePositive(pref.fadeDurationMs, CARET_FADE_MS),
    blinkHalfPeriodMs: finitePositive(
      pref.blinkHalfPeriodMs,
      CARET_BLINK_HALF_PERIOD_MS,
    ),
    reducedMotion: prefersReduced,
    nonBlinking: pref.nonBlinking === true || testMode,
    testMode,
  };
}
