import type { CapturedPlacement } from "./floatingReference.js";
import type {
  EditorImageFloatingLayout,
  EditorPosition,
  EditorState,
  EditorTextBoxData,
  EditorParagraphNode,
  EditorTextRun,
} from "@/core/model.js";
import { getParagraphs, getRunTextBox } from "@/core/model.js";
import { normalizeSelection } from "@/core/selection.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "./selectedObjectRun.js";
import {
  topLeftShiftForResize,
  shiftFloatingOffsets,
  type CenterShift,
} from "./floatingResize.js";
import { handleSignVector } from "@/core/geometry/objectTransform.js";
import type { ResizeHandleDirection } from "@/core/geometry/objectTransform.js";
import {
  applyMoveWithText,
  floatingToWrapPreset,
  isFloatingFixedPosition,
  materializeFloatingOffset,
  wrapPresetToFloating,
  type WrapPreset,
} from "./floatingLayout.js";
import {
  moveSelectedObjectRunToPosition,
  patchMovedObjectRun,
} from "./moveObjectRun.js";

/** Minimum size (px) a text box may shrink to — matches image resize. */
const MIN_TEXT_BOX_SIZE_PX = 24;

export type SelectedTextBoxRun = SelectedObjectRun;

export function getSelectedTextBoxRun(
  state: EditorState,
): SelectedTextBoxRun | null {
  return getSelectedObjectRun(state, (run): boolean => run.kind === "textBox");
}

export interface ResizeTextBoxOptions {
  /**
   * The handle that was dragged (one of the 8 compass directions). Determines
   * which edges move: a west/north drag must shift the floating anchor offset so
   * the opposite (east/south) edge stays fixed, and a height-changing drag
   * disables auto-fit so the manual height sticks.
   */
  handleDirection?: ResizeHandleDirection;
  /**
   * Page-space center displacement reported by the rotation-aware resize
   * solver. Converts to an offset change for the unrotated top-left so the
   * opposite handle stays fixed for rotated frames too.
   */
  centerShift?: CenterShift;
  /**
   * Total size change since the gesture captured its starting frame. A live
   * resize session re-applies the absolute size on every pointer move, so
   * deriving the delta from the already resized current box would accumulate
   * top-left drift. Absent, it falls back to current-vs-next.
   */
  widthDelta?: number;
  heightDelta?: number;
}

/**
 * Center shift implied by a plain (unrotated) handle drag, used when a caller
 * does not supply the rotation-aware solver's shift. `shiftFloatingOffsets`
 * converts it to the top-left offset change so the opposite edge stays fixed.
 */
function legacyCenterShift(
  direction: ResizeHandleDirection,
  widthDelta: number,
  heightDelta: number,
): CenterShift {
  const sign = handleSignVector(direction);
  return {
    x: (sign.x * widthDelta) / 2,
    y: (sign.y * heightDelta) / 2,
  };
}

/** Normalize an angle to the [0, 360) range; `0` collapses to `undefined`. */
function normalizeRotation(rotation: number): number | undefined {
  if (!Number.isFinite(rotation)) {
    return undefined;
  }
  const normalized = ((rotation % 360) + 360) % 360;
  return normalized === 0 ? undefined : normalized;
}

export function rotateSelectedTextBox(
  state: EditorState,
  rotation: number,
): EditorState {
  const selected = getSelectedTextBoxRun(state);
  if (!selected || !getRunTextBox(selected.run)) {
    return state;
  }

  const nextRotation = normalizeRotation(rotation);
  const { paragraphIndex, run: targetRun } = selected;

  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }

      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun =>
          run.id === targetRun.id && run.kind === "textBox"
            ? {
                ...run,
                textBox: { ...run.textBox, rotation: nextRotation },
              }
            : cloneRun(run),
        ),
      };
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}

/** Current rotation (degrees) of the selected text box, or `0`. */
export function getSelectedTextBoxRotation(state: EditorState): number {
  const selected = getSelectedTextBoxRun(state);
  const textBox = selected && getRunTextBox(selected.run);
  return textBox?.rotation ?? 0;
}

export function getSelectedTextBoxWrapPreset(
  state: EditorState,
): WrapPreset | null {
  const selected = getSelectedTextBoxRun(state);
  const textBox = selected && getRunTextBox(selected.run);
  if (!textBox) {
    return null;
  }
  return floatingToWrapPreset(textBox.floating);
}

export function isSelectedTextBoxFixedPosition(state: EditorState): boolean {
  const selected = getSelectedTextBoxRun(state);
  const textBox = selected && getRunTextBox(selected.run);
  return isFloatingFixedPosition(textBox?.floating);
}

/**
 * Translates the selected floating text box by a page-space delta. Inline
 * boxes and zero/non-finite deltas are identity, so a drag on a non-floating
 * box never mutates the document (OT-04).
 */
export function moveSelectedFloatingTextBoxBy(
  state: EditorState,
  deltaX: number,
  deltaY: number,
): EditorState {
  if (
    !Number.isFinite(deltaX) ||
    !Number.isFinite(deltaY) ||
    (deltaX === 0 && deltaY === 0)
  ) {
    return state;
  }
  const selected = getSelectedTextBoxRun(state);
  const textBox = selected && getRunTextBox(selected.run);
  if (!textBox?.floating) {
    return state;
  }
  return patchSelectedTextBoxFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      floating ? shiftFloatingOffsets(floating, deltaX, deltaY) : floating,
  );
}

/**
 * Sets both floating offsets of the selected text box in page-space logical px,
 * dropping any `align` so the resolved position is exactly the requested one.
 * Used by the anchor marker's bounded settle pass and by callers that need an
 * exact target rather than an edge rule.
 */
export function setSelectedFloatingTextBoxOffset(
  state: EditorState,
  offsetX: number,
  offsetY: number,
): EditorState {
  if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
    return state;
  }
  const selected = getSelectedTextBoxRun(state);
  if (!selected || !getRunTextBox(selected.run)?.floating) {
    return state;
  }
  return patchSelectedTextBoxFloating(state, (floating) =>
    floating
      ? {
          ...floating,
          positionH: materializeFloatingOffset(floating.positionH, offsetX),
          positionV: materializeFloatingOffset(floating.positionV, offsetY),
        }
      : floating,
  );
}

/** Moves the selected text-box run to `targetPosition` (cross-page reanchor). */
export function moveSelectedTextBoxToPosition(
  state: EditorState,
  targetPosition: EditorPosition,
): EditorState {
  return moveSelectedObjectRunToPosition(
    state,
    getSelectedTextBoxRun(state),
    "textBox",
    targetPosition,
  );
}

/**
 * Moves the selected floating text box to another paragraph and applies the
 * page-space offsets there in one state write, restoring the object selection
 * (OT-04). Inline boxes and non-finite offsets are identity.
 */
export function reanchorSelectedFloatingTextBox(
  state: EditorState,
  targetPosition: EditorPosition,
  offsetX: number,
  offsetY: number,
): EditorState {
  if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
    return state;
  }
  const selected = getSelectedTextBoxRun(state);
  const textBox = selected && getRunTextBox(selected.run);
  if (!selected || !textBox?.floating) {
    return state;
  }
  // wp:anchor@locked ("lock anchor") freezes the owner paragraph, not the
  // geometry: the box may still be dragged within its anchor, but its run must
  // not be reassigned to another paragraph (OT-04).
  if (textBox.floating.locked) {
    return state;
  }

  const moved = moveSelectedTextBoxToPosition(state, targetPosition);
  if (moved === state) {
    return patchSelectedTextBoxFloating(moved, (floating) =>
      floating
        ? {
            ...floating,
            positionH: materializeFloatingOffset(floating.positionH, offsetX),
            positionV: materializeFloatingOffset(floating.positionV, offsetY),
          }
        : floating,
    );
  }

  return patchMovedObjectRun(
    moved,
    targetPosition,
    "textBox",
    (payload): EditorTextBoxData | undefined => {
      const box = payload as EditorTextBoxData;
      const floating = box.floating;
      if (!floating) return box;
      return {
        ...box,
        floating: {
          ...floating,
          positionH: materializeFloatingOffset(floating.positionH, offsetX),
          positionV: materializeFloatingOffset(floating.positionV, offsetY),
        },
      };
    },
  );
}

/** Patches the selected text box's `floating` field (or removes it for inline). */
function patchSelectedTextBoxFloating(
  state: EditorState,
  next: (
    floating: EditorTextBoxData["floating"],
  ) => EditorTextBoxData["floating"],
): EditorState {
  const selected = getSelectedTextBoxRun(state);
  if (!selected || !getRunTextBox(selected.run)) {
    return state;
  }

  const { paragraphIndex, run: targetRun } = selected;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }

      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun => {
          if (run.id !== targetRun.id || run.kind !== "textBox") {
            return cloneRun(run);
          }
          const floating = next(run.textBox.floating);
          const textBox: EditorTextBoxData = { ...run.textBox };
          if (floating) {
            textBox.floating = floating;
          } else {
            delete textBox.floating;
          }
          return { ...run, textBox };
        }),
      };
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}

export function setSelectedTextBoxWrapPreset(
  state: EditorState,
  preset: WrapPreset,
): EditorState {
  return patchSelectedTextBoxFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      wrapPresetToFloating(floating, preset),
  );
}

export function setSelectedTextBoxFixedPosition(
  state: EditorState,
  fixed: boolean,
  placement?: CapturedPlacement,
): EditorState {
  return patchSelectedTextBoxFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      floating ? applyMoveWithText(floating, fixed, placement) : floating,
  );
}

export function resizeSelectedTextBox(
  state: EditorState,
  width: number,
  height: number,
  options: ResizeTextBoxOptions = {},
): EditorState {
  const selected = getSelectedTextBoxRun(state);
  const selectedTextBox = selected && getRunTextBox(selected.run);
  if (!selected || !selectedTextBox) {
    return state;
  }

  const direction = options.handleDirection ?? "se";
  const changesHeight = direction.includes("n") || direction.includes("s");

  const nextWidth = Number.isFinite(width)
    ? Math.max(MIN_TEXT_BOX_SIZE_PX, width)
    : selectedTextBox.width;
  const nextHeight = Number.isFinite(height)
    ? Math.max(MIN_TEXT_BOX_SIZE_PX, height)
    : selectedTextBox.height;

  const { paragraphIndex, run: targetRun } = selected;
  const widthDelta = options.widthDelta ?? nextWidth - selectedTextBox.width;
  const heightDelta =
    options.heightDelta ?? nextHeight - selectedTextBox.height;
  // The solver reports how the center moved; the stored offsets address the
  // unrotated top-left, hence the half-delta conversion.
  const topLeftShift = topLeftShiftForResize(
    options.centerShift ??
      legacyCenterShift(direction, widthDelta, heightDelta),
    widthDelta,
    heightDelta,
  );

  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }

      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun => {
          if (run.id !== targetRun.id || run.kind !== "textBox") {
            return cloneRun(run);
          }

          const textBox = run.textBox;
          const nextTextBox: EditorTextBoxData = {
            ...textBox,
            width: nextWidth,
            height: nextHeight,
          };

          if (changesHeight && textBox.body?.autoFit) {
            nextTextBox.body = { ...textBox.body, autoFit: false };
          }

          if (textBox.floating) {
            nextTextBox.floating = shiftFloatingOffsets(
              textBox.floating,
              topLeftShift.x,
              topLeftShift.y,
            );
          }

          return { ...run, textBox: nextTextBox };
        }),
      };
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}
