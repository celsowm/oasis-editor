/**
 * Caret viewport-follow policy (Wordcraft `canvas.rs` parity).
 *
 * After a reveal cause (keyboard navigation or typed input) the caret rect is
 * expanded by a fixed margin and overshot against the visible viewport: only
 * the axis/edge that falls outside moves, by exactly the overshoot amount.
 * Pure and DOM-free so tests can drive the geometry directly.
 */
import {
  getParagraphLength,
  getParagraphs,
  type EditorState,
} from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import type { CaretCause, CaretRect } from "./caretTiming.js";
import { isGlideCause } from "./caretTiming.js";

/** Horizontal margin kept between the caret and the viewport edge. */
export const CARET_SCROLL_MARGIN_X_PX = 40;
/** Vertical margin kept between the caret and the viewport edge. */
export const CARET_SCROLL_MARGIN_Y_PX = 60;

export interface CaretScrollDelta {
  left: number;
  top: number;
}

/**
 * How far a caret interval lies outside a view interval: negative when the
 * caret starts before/above the view, positive when it ends after/below it,
 * otherwise zero. Mirrors Wordcraft's `overshoot`.
 */
export function caretScrollOvershoot(
  targetMin: number,
  targetMax: number,
  viewMin: number,
  viewMax: number,
): number {
  if (targetMin < viewMin) return targetMin - viewMin;
  if (targetMax > viewMax) return targetMax - viewMax;
  return 0;
}

/** Viewport scroll delta that brings the expanded caret rect into view. */
export function computeCaretScrollDelta(
  caret: CaretRect,
  viewport: CaretRect,
  margins: { x: number; y: number } = {
    x: CARET_SCROLL_MARGIN_X_PX,
    y: CARET_SCROLL_MARGIN_Y_PX,
  },
): CaretScrollDelta {
  return {
    left: caretScrollOvershoot(
      caret.left - margins.x,
      caret.right + margins.x,
      viewport.left,
      viewport.right,
    ),
    top: caretScrollOvershoot(
      caret.top - margins.y,
      caret.bottom + margins.y,
      viewport.top,
      viewport.bottom,
    ),
  };
}

/**
 * Only keyboard navigation and typed input reveal the caret. Pointer,
 * programmatic and view-only updates, whole-story selections and gestures
 * that suppress reveal keep the viewport where it is.
 */
export function shouldRevealCaret(
  cause: CaretCause,
  options: { suppress?: boolean; wholeStorySelection?: boolean } = {},
): boolean {
  if (options.suppress || options.wholeStorySelection) return false;
  return isGlideCause(cause);
}

/** True when a non-collapsed selection covers the whole active story. */
export function isWholeStorySelection(state: EditorState): boolean {
  const { anchor, focus } = state.selection;
  if (
    anchor.paragraphId === focus.paragraphId &&
    anchor.runId === focus.runId &&
    anchor.offset === focus.offset
  ) {
    return false;
  }
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) return false;
  const paragraphs = getParagraphs(state);
  if (paragraphs.length === 0) return false;
  const last = paragraphs[paragraphs.length - 1]!;
  return (
    normalized.startIndex === 0 &&
    normalized.startParagraphOffset === 0 &&
    normalized.endIndex === paragraphs.length - 1 &&
    normalized.endParagraphOffset === getParagraphLength(last)
  );
}
