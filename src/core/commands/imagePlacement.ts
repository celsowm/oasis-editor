import type { CapturedPlacement } from "./floatingReference.js";
import type {
  EditorPosition,
  EditorState,
  EditorImageRunData,
  EditorImageFloatingLayout,
  EditorImageFloatingPosition,
  EditorTextRun,
} from "@/core/model.js";
import { getParagraphs } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { shiftFloatingOffsets } from "./floatingResize.js";
import { normalizeSelection } from "@/core/selection.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import {
  applyMoveWithText,
  floatingToWrapPreset,
  isFloatingFixedPosition,
  wrapPresetToFloating,
  type WrapPreset,
} from "./floatingLayout.js";
import {
  moveSelectedObjectRunToPosition,
  patchMovedObjectRun,
} from "./moveObjectRun.js";
import {
  getSelectedImage,
  getSelectedImageRun,
  patchSelectedImage,
} from "./imageSelection.js";

/**
 * Translates the selected floating image by a page-space delta (logical CSS
 * px). Inline images have no floating offsets and are left untouched; this is
 * the free-placement drag path, separate from inline reordering.
 */
export function moveSelectedFloatingImageBy(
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
  const image = getSelectedImage(state);
  if (!image?.floating) {
    return state;
  }
  return patchSelectedImageFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      floating ? shiftFloatingOffsets(floating, deltaX, deltaY) : floating,
  );
}

/**
 * Materializes a floating axis as an explicit offset, dropping any `align` so
 * the resolved position is exactly the requested one. Used when a placement
 * must be preserved across a reference or anchor change.
 */
function floatingExplicitOffset(
  position: EditorImageFloatingPosition | undefined,
  offsetPx: number,
): EditorImageFloatingPosition {
  const { align: _align, ...rest } = position ?? {};
  return {
    ...(rest as EditorImageFloatingPosition),
    offset: offsetPx * EMU_PER_PX,
  };
}

/**
 * Sets both floating offsets in page-space logical px, replacing alignment
 * with the equivalent explicit offset. Cross-page reanchoring needs an exact
 * target, not an edge rule (OT-04).
 */
export function setSelectedFloatingImageOffset(
  state: EditorState,
  offsetX: number,
  offsetY: number,
): EditorState {
  if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
    return state;
  }
  if (!getSelectedImage(state)?.floating) {
    return state;
  }
  return patchSelectedImageFloating(state, (floating) =>
    floating ? withFloatingOffsets(floating, offsetX, offsetY) : floating,
  );
}

function withFloatingOffsets(
  floating: EditorImageFloatingLayout,
  offsetX: number,
  offsetY: number,
): EditorImageFloatingLayout {
  return {
    ...floating,
    positionH: floatingExplicitOffset(floating.positionH, offsetX),
    positionV: floatingExplicitOffset(floating.positionV, offsetY),
  };
}

/**
 * Moves the selected floating image to a new anchor paragraph and rebases its
 * offsets so the page-space placement is preserved (OT-04 cross-page drag).
 * The caller captures the offsets from the post-drag snapshot, i.e. against
 * the target anchor's reference origins. One deterministic pass; pagination
 * settling around the new anchor is the layout's responsibility.
 */
export function reanchorSelectedFloatingImage(
  state: EditorState,
  targetPosition: EditorPosition,
  offsetX: number,
  offsetY: number,
): EditorState {
  if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
    return state;
  }
  const image = getSelectedImage(state);
  if (!image?.floating) {
    return state;
  }
  // wp:anchor@locked ("lock anchor") freezes the owner paragraph, not the
  // geometry: the object may still be dragged within its anchor, but its run
  // must not be reassigned to another paragraph (OT-04).
  if (image.floating.locked) {
    return state;
  }

  const moved = moveSelectedImageToPosition(state, targetPosition);
  if (moved === state) {
    // Same paragraph/offset: the selection still wraps the object.
    return setSelectedFloatingImageOffset(state, offsetX, offsetY);
  }

  return patchMovedObjectRun(
    moved,
    targetPosition,
    "image",
    (payload): EditorImageRunData | undefined => {
      const image = payload as EditorImageRunData;
      const floating = image.floating;
      if (!floating) return image;
      return {
        ...image,
        floating: withFloatingOffsets(floating, offsetX, offsetY),
      };
    },
  );
}

export function getSelectedImageWrapPreset(
  state: EditorState,
): WrapPreset | null {
  const image = getSelectedImage(state);
  if (!image) {
    return null;
  }
  return floatingToWrapPreset(image.floating);
}

export function isSelectedImageFixedPosition(state: EditorState): boolean {
  const image = getSelectedImage(state);
  return isFloatingFixedPosition(image?.floating);
}

/** Patches the selected image's `floating` field (or removes it for inline). */
function patchSelectedImageFloating(
  state: EditorState,
  next: (
    floating: EditorImageRunData["floating"],
  ) => EditorImageRunData["floating"],
): EditorState {
  return patchSelectedImage(state, (image) => {
    const floating = next(image.floating);
    if (floating) return { ...image, floating };
    const { floating: _removed, ...rest } = image;
    return rest;
  });
}

export function setSelectedImageWrapPreset(
  state: EditorState,
  preset: WrapPreset,
): EditorState {
  return patchSelectedImageFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      wrapPresetToFloating(floating, preset),
  );
}

export function setSelectedImageFixedPosition(
  state: EditorState,
  fixed: boolean,
  placement?: CapturedPlacement,
): EditorState {
  return patchSelectedImageFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      floating ? applyMoveWithText(floating, fixed, placement) : floating,
  );
}

/**
 * Sets the tight/through wrap contour for the image run identified by `runId`.
 * Matches by run id (not the current selection) because the polygon is traced
 * asynchronously and applied after the alpha decode resolves. Passing an empty
 * polygon removes the contour. Selection is preserved.
 */
export function setImageWrapPolygon(
  state: EditorState,
  runId: string,
  polygon: EditorImageRunData["wrapPolygon"],
): EditorState {
  const paragraphs = getParagraphs(state);
  let matched = false;
  for (const [index, paragraph] of paragraphs.entries()) {
    if (!paragraph.runs.some((run) => run.kind === "image" && run.id === runId))
      continue;
    matched = true;
    const runs = paragraph.runs.map((run): EditorTextRun => {
      if (run.kind !== "image" || run.id !== runId) return run;
      const image = { ...run.image };
      if (polygon?.length) image.wrapPolygon = polygon;
      else delete image.wrapPolygon;
      return { ...run, image };
    });
    paragraphs[index] = { ...paragraph, runs };
  }
  if (!matched) return state;
  return cloneStateWithParagraphs(
    state,
    paragraphs,
    preserveSelectionByParagraphOffsets(paragraphs, normalizeSelection(state)),
  );
}

export function moveSelectedImageToPosition(
  state: EditorState,
  targetPosition: EditorPosition,
): EditorState {
  return moveSelectedObjectRunToPosition(
    state,
    getSelectedImageRun(state),
    "image",
    targetPosition,
  );
}
