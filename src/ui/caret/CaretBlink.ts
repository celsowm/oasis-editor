/**
 * Pure, DOM-free blink opacity policy (CARET-06).
 *
 * Wordcraft's reference cycle holds the caret fully on for the first 530 ms,
 * then linearly fades out over 100 ms into a 530 ms off half-period, then fades
 * back in over 100 ms. In other words, each fade starts at a half-period
 * boundary: 0.53→0.63 (off) and 1.06→1.16 (on). The controller chooses when
 * to restart the visible phase; this module only answers "opacity at time t?".
 */
import {
  CARET_BLINK_FULL_PERIOD_MS,
  CARET_BLINK_HALF_PERIOD_MS,
  CARET_FADE_MS,
} from "./caretTiming.js";

export interface CaretBlinkOptions {
  /** false => steady visible caret (deterministic/test mode). */
  enabled?: boolean;
  /** reduced motion keeps blinking but removes the fades. */
  reducedMotion?: boolean;
  /** a distinct accessibility mode: never blinks. */
  nonBlinking?: boolean;
  halfPeriodMs?: number;
  fadeMs?: number;
}

export class CaretBlink {
  private phaseStartMs: number;
  private readonly opts: Required<CaretBlinkOptions>;

  constructor(options: CaretBlinkOptions = {}, nowMs = 0) {
    this.opts = {
      enabled: options.enabled ?? true,
      reducedMotion: options.reducedMotion ?? false,
      nonBlinking: options.nonBlinking ?? false,
      halfPeriodMs: options.halfPeriodMs ?? CARET_BLINK_HALF_PERIOD_MS,
      fadeMs: options.fadeMs ?? CARET_FADE_MS,
    };
    this.phaseStartMs = Number.isFinite(nowMs) ? nowMs : 0;
  }

  /** Begin a new visible phase at `nowMs` (real key/input/focus activity). */
  restart(nowMs: number): void {
    this.phaseStartMs = Number.isFinite(nowMs) ? nowMs : 0;
  }

  get startMs(): number {
    return this.phaseStartMs;
  }

  /** True during the 100 ms fade at a half-period boundary. */
  isFading(nowMs: number): boolean {
    const { enabled, nonBlinking, halfPeriodMs, fadeMs, reducedMotion } =
      this.opts;
    if (!enabled || nonBlinking || reducedMotion) return false;
    const since = nowMs - this.phaseStartMs;
    if (!Number.isFinite(since) || since < halfPeriodMs) return false;
    const period = Math.max(2 * halfPeriodMs, CARET_BLINK_FULL_PERIOD_MS);
    const phase = ((since % period) + period) % period;
    const into = phase < halfPeriodMs ? phase : phase - halfPeriodMs;
    return into < fadeMs;
  }

  /** Next time the blink opacity starts changing; Infinity when steady. */
  nextTransitionMs(nowMs: number): number {
    const { enabled, nonBlinking, halfPeriodMs, fadeMs, reducedMotion } =
      this.opts;
    if (!enabled || nonBlinking || reducedMotion)
      return Number.POSITIVE_INFINITY;
    const since = nowMs - this.phaseStartMs;
    if (!Number.isFinite(since) || since < halfPeriodMs) {
      return this.phaseStartMs + halfPeriodMs;
    }
    const period = Math.max(2 * halfPeriodMs, CARET_BLINK_FULL_PERIOD_MS);
    const elapsedPeriods = Math.floor(since / period);
    const phase = since - elapsedPeriods * period;
    const turningOn = phase < halfPeriodMs;
    const into = turningOn ? phase : phase - halfPeriodMs;
    const base = this.phaseStartMs + elapsedPeriods * period;
    if (into < fadeMs) {
      return base + (turningOn ? 0 : halfPeriodMs) + fadeMs;
    }
    return base + (turningOn ? halfPeriodMs : period);
  }

  opacity(nowMs: number): number {
    const { enabled, reducedMotion, nonBlinking, halfPeriodMs, fadeMs } =
      this.opts;
    if (!enabled || nonBlinking) return 1;
    // Non-finite clocks and a not-yet-elapsed half-period are fully on.
    if (!Number.isFinite(nowMs)) return 1;
    const since = nowMs - this.phaseStartMs;
    if (!Number.isFinite(since) || since < halfPeriodMs) return 1;
    const half = Math.max(1, halfPeriodMs);
    const period = Math.max(2 * half, CARET_BLINK_FULL_PERIOD_MS);
    const phase = ((since % period) + period) % period;
    const turningOn = phase < half;
    const into = turningOn ? phase : phase - half;
    if (reducedMotion) return turningOn ? 1 : 0;
    const done = Math.min(1, Math.max(0, into / Math.max(1, fadeMs)));
    return turningOn ? done : 1 - done;
  }
}
