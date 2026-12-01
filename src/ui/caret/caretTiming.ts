/**
 * Pure caret timing primitives (CARET-05/06).
 *
 * Values and easing are the behavioral reference published by Wordcraft's
 * `caret_glide.rs` (Word for Windows 16.0.20326 at 100% zoom / 144 Hz). This is
 * a reference policy, not a claim of universal Word parity. The module is
 * deliberately DOM-free so it can be driven by an injected clock in tests.
 */

/** Time for a keyboard-driven caret move to reach its destination. */
export const CARET_GLIDE_MS = 100;
/** Linear fade used at blink boundaries and for presentation transitions. */
export const CARET_FADE_MS = 100;
/** Moves shorter than half a pixel do not start a glide. */
export const CARET_MIN_MOVE_PX = 0.5;
/** A caret just outside the viewport may still glide (Wordcraft policy). */
export const CARET_OFFSCREEN_SLACK_PX = 48;
/** One visible or hidden half-period of the resting blink cycle. */
export const CARET_BLINK_HALF_PERIOD_MS = 530;
/** Full visible + hidden blink cycle. */
export const CARET_BLINK_FULL_PERIOD_MS = CARET_BLINK_HALF_PERIOD_MS * 2;

export interface CaretPoint {
  x: number;
  y: number;
}

/** A caret bar may be slanted for rotated/vertical text. */
export interface CaretBar {
  start: CaretPoint;
  end: CaretPoint;
}

export type CaretCause =
  | "keyboard"
  | "typing"
  | "pointer"
  | "composition"
  | "programmatic"
  | "history"
  | "view"
  | "scroll"
  | "reset";

/** Clamp to [0, 1]; non-finite input resolves to 1 (completed motion). */
export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

/** cubic-bezier(0, 0, 0, 1) approximation used by Wordcraft's caret glide. */
export function easeCaret(elapsedFraction: number): number {
  const s = clampUnit(elapsedFraction);
  return 3 * Math.pow(s, 2 / 3) - 2 * s;
}

export function interpolateCaretBar(
  from: CaretBar,
  to: CaretBar,
  progress: number,
): CaretBar {
  const p = clampUnit(progress);
  const mix = (a: number, b: number): number => a + (b - a) * p;
  return {
    start: {
      x: mix(from.start.x, to.start.x),
      y: mix(from.start.y, to.start.y),
    },
    end: {
      x: mix(from.end.x, to.end.x),
      y: mix(from.end.y, to.end.y),
    },
  };
}

export function caretBarsEqual(left: CaretBar, right: CaretBar): boolean {
  return (
    left.start.x === right.start.x &&
    left.start.y === right.start.y &&
    left.end.x === right.end.x &&
    left.end.y === right.end.y
  );
}

export interface CaretRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Largest endpoint displacement; guards against non-finite coordinates. */
export function caretBarDistance(left: CaretBar, right: CaretBar): number {
  const endpoints = [
    [left.start, right.start],
    [left.end, right.end],
  ] as const;
  let max = 0;
  for (const [a, b] of endpoints) {
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (!Number.isFinite(dx) || !Number.isFinite(dy))
      return Number.POSITIVE_INFINITY;
    max = Math.max(max, dx, dy);
  }
  return max;
}

/** True when both endpoints lie inside the rect (optionally expanded). */
export function caretBarWithinRect(
  bar: CaretBar,
  rect: CaretRect,
  slack = 0,
): boolean {
  const inside = (p: CaretPoint): boolean =>
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.x >= rect.left - slack &&
    p.x <= rect.right + slack &&
    p.y >= rect.top - slack &&
    p.y <= rect.bottom + slack;
  return inside(bar.start) && inside(bar.end);
}

/** True for causes that may glide (pointer/programmatic/IME are immediate). */
export function isGlideCause(cause: CaretCause): boolean {
  return cause === "keyboard" || cause === "typing";
}
