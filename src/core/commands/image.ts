import type { CapturedPlacement } from "./floatingReference.js";
import type {
  EditorParagraphNode,
  EditorPosition,
  EditorState,
  EditorImageRunData,
  EditorImageBorder,
  EditorImageCrop,
  EditorImageCropShape,
  EditorImageFloatingLayout,
  EditorImageFloatingPosition,
  EditorLineDash,
  EditorTextRun,
} from "@/core/model.js";
import { PX_PER_CM, EMU_PER_PX } from "@/core/units.js";
import {
  handleSignVector,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";
import {
  shiftFloatingOffsets,
  topLeftShiftForResize,
} from "./floatingResize.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "./selectedObjectRun.js";
import {
  applyMoveWithText,
  floatingToWrapPreset,
  isFloatingFixedPosition,
  wrapPresetToFloating,
  type WrapPreset,
} from "./floatingLayout.js";
import {
  getParagraphLength,
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import {
  createImageCaptionParagraph,
  getCaptionSelectionOffset,
  getImageCaptionText,
  isImageCaptionParagraph,
  renumberImageCaptionParagraphs,
  updateImageCaptionParagraph,
} from "@/core/document/imageCaptions.js";
import {
  findParagraphIndex,
  isSelectionCollapsed,
  normalizeSelection,
} from "@/core/selection.js";
import {
  getStyleAtOffset,
  insertRunsAtOffset,
  buildParagraphFromRuns,
  sliceRuns,
} from "@/core/document/paragraphRuns.js";
import {
  cloneParagraph,
  cloneRun,
  cloneParagraphs,
} from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  preserveSelectionByParagraphOffsets,
  withSelection,
} from "@/core/selection/rangeEditing.js";

export type SelectedImageRun = SelectedObjectRun;

export function getSelectedImageRun(
  state: EditorState,
): SelectedImageRun | null {
  return getSelectedObjectRun(state, (run): boolean => run.kind === "image");
}

export function insertImageAtSelection(
  state: EditorState,
  image: EditorImageRunData,
): EditorState {
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);

  const insertedRun = createEditorStyledRun(
    "\uFFFC",
    getStyleAtOffset(paragraph, offset),
    image,
  );
  const nextParagraph = insertRunsAtOffset(paragraph, offset, [insertedRun]);
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : cloneParagraph(candidate),
  );

  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(nextParagraph, offset + 1)),
  );
}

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
  const selected = getSelectedImageRun(state);
  const image = selected && getRunImage(selected.run);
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
  const selected = getSelectedImageRun(state);
  if (!selected || !getRunImage(selected.run)?.floating) {
    return state;
  }
  return patchSelectedImageFloating(
    state,
    (floating): EditorImageFloatingLayout | undefined =>
      floating
        ? {
            ...floating,
            positionH: floatingExplicitOffset(floating.positionH, offsetX),
            positionV: floatingExplicitOffset(floating.positionV, offsetY),
          }
        : floating,
  );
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
  const selected = getSelectedImageRun(state);
  const image = selected && getRunImage(selected.run);
  if (!selected || !image?.floating) {
    return state;
  }

  const moved = moveSelectedImageToPosition(state, targetPosition);
  if (moved === state) {
    // Same paragraph/offset: the selection still wraps the object.
    return setSelectedFloatingImageOffset(state, offsetX, offsetY);
  }

  const baseParagraphs = getParagraphs(moved);
  const targetIndex = findParagraphIndex(
    baseParagraphs,
    targetPosition.paragraphId,
  );
  if (targetIndex < 0) return moved;
  const targetParagraph = baseParagraphs[targetIndex]!;

  // The inline move leaves the caret just after the replacement character, so
  // the inserted object occupies the offset immediately before it. Locate that
  // run by offset: the move re-inserts a new run (new identity).
  const focusOffset =
    moved.selection.focus.paragraphId === targetParagraph.id
      ? positionToParagraphOffset(targetParagraph, moved.selection.focus)
      : 0;
  const wantedOffset = Math.max(0, focusOffset - 1);

  const patchRun = (run: EditorTextRun): EditorTextRun => {
    if (run.kind !== "image" || !run.image.floating) return cloneRun(run);
    return {
      ...run,
      image: {
        ...run.image,
        floating: {
          ...run.image.floating,
          positionH: floatingExplicitOffset(
            run.image.floating.positionH,
            offsetX,
          ),
          positionV: floatingExplicitOffset(
            run.image.floating.positionV,
            offsetY,
          ),
        },
      },
    };
  };

  let movedOffset = -1;
  let walk = 0;
  const nextParagraphs = baseParagraphs.map(
    (paragraph, index): EditorParagraphNode => {
      if (index !== targetIndex) return cloneParagraph(paragraph);
      return {
        ...cloneParagraph(paragraph),
        runs: paragraph.runs.map((run): EditorTextRun => {
          const runStart = walk;
          walk += run.text.length;
          if (
            movedOffset < 0 &&
            run.kind === "image" &&
            wantedOffset >= runStart &&
            wantedOffset < runStart + run.text.length
          ) {
            movedOffset = runStart;
            return patchRun(run);
          }
          // Fall back to the only image in the target paragraph when the caret
          // offset did not point at one (e.g. insertion split at a boundary).
          if (movedOffset < 0 && run.kind === "image") {
            movedOffset = runStart;
            return patchRun(run);
          }
          return cloneRun(run);
        }),
      };
    },
  );

  const movedParagraph = nextParagraphs[targetIndex]!;
  if (movedOffset < 0) return moved;
  return cloneStateWithParagraphs(moved, nextParagraphs, {
    anchor: paragraphOffsetToPosition(movedParagraph, movedOffset),
    focus: paragraphOffsetToPosition(movedParagraph, movedOffset + 1),
  });
}

export interface ResizeImageOptions {
  /** The dragged handle; controls which edge stays fixed. Defaults to `se`. */
  handleDirection?: ResizeHandleDirection;
  /** Page-space center displacement reported by the rotation-aware solver. */
  centerShift?: { x: number; y: number };
}

export function resizeSelectedImage(
  state: EditorState,
  width: number,
  height: number,
  options: ResizeImageOptions = {},
): EditorState {
  // Keep fractional dimensions: the resize solver computes in logical CSS
  // pixels and rounding here would accumulate drift across a drag (OT-B03).
  // Quantization belongs to persistence/display, never to the gesture path.
  return patchSelectedImage(state, (image) => {
    const nextWidth = Number.isFinite(width)
      ? Math.max(24, width)
      : image.width;
    const nextHeight = Number.isFinite(height)
      ? Math.max(24, height)
      : image.height;
    const nextImage: EditorImageRunData = {
      ...image,
      width: nextWidth,
      height: nextHeight,
    };
    if (!image.floating) {
      return nextImage;
    }

    const direction = options.handleDirection ?? "se";
    const widthDelta = nextWidth - image.width;
    const heightDelta = nextHeight - image.height;
    const sign = handleSignVector(direction);
    const centerShift = options.centerShift ?? {
      x: (sign.x * widthDelta) / 2,
      y: (sign.y * heightDelta) / 2,
    };
    const topLeftShift = topLeftShiftForResize(
      centerShift,
      widthDelta,
      heightDelta,
    );
    return {
      ...nextImage,
      floating: shiftFloatingOffsets(
        image.floating,
        topLeftShift.x,
        topLeftShift.y,
      ),
    };
  });
}

/** Minimum on-screen image dimension in CSS px (mirrors resizeSelectedImage). */
const MIN_IMAGE_PX = 24;

/** Displayed size of the selected image, in centimetres, or `null`. */
export function getSelectedImageSizeCm(
  state: EditorState,
): { width: number; height: number } | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) {
    return null;
  }
  return {
    width: image.width / PX_PER_CM,
    height: image.height / PX_PER_CM,
  };
}

/**
 * Sets the displayed width from a centimetre value, scaling the height by the
 * current aspect ratio (Word locks aspect for pictures).
 */
export function setSelectedImageWidthCm(
  state: EditorState,
  cm: number,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image || !Number.isFinite(cm) || cm <= 0) {
    return state;
  }
  const nextWidth = Math.max(MIN_IMAGE_PX, Math.round(cm * PX_PER_CM));
  const ratio = image.height / image.width;
  return resizeSelectedImage(state, nextWidth, nextWidth * ratio);
}

/** Sets the displayed height from a centimetre value, scaling width to match. */
export function setSelectedImageHeightCm(
  state: EditorState,
  cm: number,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image || !Number.isFinite(cm) || cm <= 0) {
    return state;
  }
  const nextHeight = Math.max(MIN_IMAGE_PX, Math.round(cm * PX_PER_CM));
  const ratio = image.width / image.height;
  return resizeSelectedImage(state, nextHeight * ratio, nextHeight);
}

/** Crop fractions of the selected image (`a:srcRect`), or `null`. */
export function getSelectedImageCrop(
  state: EditorState,
): EditorImageCrop | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  return image?.crop ?? null;
}

/** Clamp a single crop side to `[0, 0.99)`; treat non-finite as 0. */
function clampCropSide(value: number | undefined): number {
  if (!value || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(value, 0.99);
}

/** Normalize crop fractions; returns `undefined` when nothing is trimmed. */
function normalizeCrop(
  crop: EditorImageCrop | null | undefined,
): EditorImageCrop | undefined {
  if (!crop) {
    return undefined;
  }
  const left = clampCropSide(crop.left);
  const top = clampCropSide(crop.top);
  const right = clampCropSide(crop.right);
  const bottom = clampCropSide(crop.bottom);
  // Keep opposite sides from crossing (leave at least 1% visible each axis).
  const safeRight = Math.min(right, Math.max(0, 0.99 - left));
  const safeBottom = Math.min(bottom, Math.max(0, 0.99 - top));
  if (left === 0 && top === 0 && safeRight === 0 && safeBottom === 0) {
    return undefined;
  }
  return { left, top, right: safeRight, bottom: safeBottom };
}

export interface ImageCropUpdate {
  crop: EditorImageCrop | null;
  /** Optional new displayed width (px) — used when cropping shrinks the box. */
  width?: number;
  /** Optional new displayed height (px). */
  height?: number;
}

/**
 * Applies a crop (and optionally a new displayed size) to the selected image.
 * Passing `crop: null` clears the crop. Round-trips to DOCX `a:srcRect`.
 */
export function setSelectedImageCrop(
  state: EditorState,
  update: ImageCropUpdate,
): EditorState {
  return patchSelectedImage(state, (image) => {
    const next: EditorImageRunData = { ...image };
    const crop = normalizeCrop(update.crop);
    if (crop) {
      next.crop = crop;
    } else {
      delete next.crop;
    }
    if (update.width !== undefined) {
      next.width = Math.max(MIN_IMAGE_PX, Math.round(update.width));
    }
    if (update.height !== undefined) {
      next.height = Math.max(MIN_IMAGE_PX, Math.round(update.height));
    }
    return next;
  });
}

/** Aspect-ratio crop preset: a numeric `width/height` ratio, or `"reset"`. */
export type ImageCropAspectMode = number | "reset";

/**
 * Computes a centred crop that makes the displayed box match `mode` (a
 * `width/height` ratio), trimming the longer axis and shrinking that box
 * dimension so the image is not distorted. `"reset"` clears the crop.
 */
export function computeImageAspectCrop(
  image: EditorImageRunData,
  mode: ImageCropAspectMode,
): ImageCropUpdate {
  if (mode === "reset") {
    return { crop: null };
  }
  const target = mode;
  const { width: W, height: H } = image;
  if (!Number.isFinite(target) || target <= 0 || W <= 0 || H <= 0) {
    return { crop: image.crop ?? null };
  }
  const c = image.crop ?? {};
  const l0 = clampCropSide(c.left);
  const t0 = clampCropSide(c.top);
  const r0 = clampCropSide(c.right);
  const b0 = clampCropSide(c.bottom);
  const currentRatio = W / H;
  if (currentRatio > target) {
    // Too wide → trim left/right, shrink the box width.
    const newWidth = H * target;
    const addFrac = ((W - newWidth) / W) * Math.max(0, 1 - l0 - r0);
    return {
      crop: { ...c, left: l0 + addFrac / 2, right: r0 + addFrac / 2 },
      width: newWidth,
    };
  }
  if (currentRatio < target) {
    // Too tall → trim top/bottom, shrink the box height.
    const newHeight = W / target;
    const addFrac = ((H - newHeight) / H) * Math.max(0, 1 - t0 - b0);
    return {
      crop: { ...c, top: t0 + addFrac / 2, bottom: b0 + addFrac / 2 },
      height: newHeight,
    };
  }
  return { crop: image.crop ?? null };
}

/** Applies an aspect-ratio crop preset to the selected image. */
export function applySelectedImageCropAspect(
  state: EditorState,
  mode: ImageCropAspectMode,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) {
    return state;
  }
  return setSelectedImageCrop(state, computeImageAspectCrop(image, mode));
}

/** Returns the selected picture's clipping geometry, or `null`. */
export function getSelectedImageCropShape(
  state: EditorState,
): EditorImageCropShape | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  return image?.cropShape ?? null;
}

/** Applies/removes a DrawingML preset geometry used as a picture mask. */
export function setSelectedImageCropShape(
  state: EditorState,
  preset: string | null,
): EditorState {
  const normalized = preset?.trim();
  return patchSelectedImage(state, (image) => {
    const next: EditorImageRunData = { ...image };
    if (!normalized || normalized === "rect") {
      delete next.cropShape;
    } else {
      next.cropShape = { preset: normalized };
      if (!next.cropFit) next.cropFit = "fill";
    }
    return next;
  });
}

/**
 * Computes a centred source crop that covers the existing display frame. The
 * frame dimensions are unchanged, matching Word's Fill command.
 */
export function computeImageFillCrop(
  image: EditorImageRunData,
): EditorImageCrop {
  const sourceWidth = image.intrinsicWidth ?? image.width;
  const sourceHeight = image.intrinsicHeight ?? image.height;
  const sourceRatio =
    sourceWidth > 0 && sourceHeight > 0
      ? sourceWidth / sourceHeight
      : image.width / Math.max(1, image.height);
  const frameRatio = image.width / Math.max(1, image.height);
  if (!Number.isFinite(sourceRatio) || !Number.isFinite(frameRatio)) {
    return {};
  }
  if (sourceRatio > frameRatio) {
    const visibleWidth = frameRatio / sourceRatio;
    const trim = Math.max(0, (1 - visibleWidth) / 2);
    return { left: trim, right: trim };
  }
  if (sourceRatio < frameRatio) {
    const visibleHeight = sourceRatio / frameRatio;
    const trim = Math.max(0, (1 - visibleHeight) / 2);
    return { top: trim, bottom: trim };
  }
  return {};
}

/** Applies Word's Fill behaviour while keeping the picture frame stable. */
export function applySelectedImageCropFill(state: EditorState): EditorState {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) return state;
  const cropped = setSelectedImageCrop(state, {
    crop: computeImageFillCrop(image),
  });
  return patchSelectedImage(cropped, (next) => ({
    ...next,
    cropFit: "fill",
  }));
}

/** Shows the complete source image inside the frame (Word's Adjust command). */
export function applySelectedImageCropFit(state: EditorState): EditorState {
  return patchSelectedImage(state, (image) => {
    const next: EditorImageRunData = { ...image, cropFit: "fit" };
    delete next.crop;
    return next;
  });
}

/** Removes crop, fit/fill state and picture mask, restoring a plain picture. */
export function resetSelectedImageCrop(state: EditorState): EditorState {
  return patchSelectedImage(state, (image) => {
    const next: EditorImageRunData = { ...image };
    delete next.crop;
    delete next.cropFit;
    delete next.cropShape;
    return next;
  });
}

/** Outline of the selected image (`pic:spPr/a:ln`), or `null`. */
export function getSelectedImageBorder(
  state: EditorState,
): EditorImageBorder | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  return image?.border ?? null;
}

/**
 * A partial edit of the image outline, as dispatched by the picture-border
 * toolbar popup. Each popup action touches one facet, so the patch merges onto
 * whatever border the image already has. `color: null` removes the outline.
 */
export interface ImageBorderPatch {
  color?: string | null;
  widthPt?: number;
  dash?: EditorLineDash;
}

/** Colour Word applies when a weight/dash is chosen before any colour. */
const DEFAULT_IMAGE_BORDER_COLOR = "#000000";

/** Merges `patch` onto the selected image's outline. `color: null` clears it. */
export function setSelectedImageBorder(
  state: EditorState,
  patch: ImageBorderPatch,
): EditorState {
  return patchSelectedImage(state, (image) => {
    if (patch.color === null) {
      const { border: _removed, ...rest } = image;
      return rest;
    }
    const border: EditorImageBorder = {
      ...(image.border ?? { color: DEFAULT_IMAGE_BORDER_COLOR }),
    };
    if (patch.color !== undefined) {
      border.color = patch.color;
    }
    if (patch.widthPt !== undefined) {
      border.widthPt = patch.widthPt;
    }
    if (patch.dash !== undefined) {
      border.dash = patch.dash;
    }
    return { ...image, border };
  });
}

/** Normalize an angle to the [0, 360) range; `0` collapses to `undefined`. */
function normalizeRotation(rotation: number): number | undefined {
  if (!Number.isFinite(rotation)) {
    return undefined;
  }
  // Fractional degrees survive the gesture path (DrawingML stores 1/60000°);
  // only the ribbon's numeric adapters quantize deliberately.
  const normalized = ((rotation % 360) + 360) % 360;
  return normalized === 0 ? undefined : normalized;
}

export function rotateSelectedImage(
  state: EditorState,
  rotation: number,
): EditorState {
  const nextRotation = normalizeRotation(rotation);
  return patchSelectedImage(state, (image) => ({
    ...image,
    rotation: nextRotation,
  }));
}

/** Current rotation (degrees) of the selected image, or `0`. */
export function getSelectedImageRotation(state: EditorState): number {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  return image?.rotation ?? 0;
}

/** True when an image is selected and can be rotated. */
export function canRotateSelectedImage(state: EditorState): boolean {
  return getSelectedImageRun(state) !== null;
}

/**
 * Word's Rotate Left/Right: rotates the selected image by a fixed step. Left
 * turns counter-clockwise by `stepDegrees`, right clockwise (using the same
 * counter-clockwise-positive convention as the interactive rotate session). A
 * no-op when no image is selected.
 */
export function rotateSelectedImageByStep(
  state: EditorState,
  direction: "left" | "right",
  stepDegrees = 90,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage || !getRunImage(selectedImage.run)) return state;
  const delta = direction === "right" ? -stepDegrees : stepDegrees;
  const nextRotation = normalizeRotation(
    getSelectedImageRotation(state) + delta,
  );
  return patchSelectedImage(state, (image) => ({
    ...image,
    rotation: nextRotation,
  }));
}

/** The flip state of the selected image (`null` when none is selected). */
export function getSelectedImageFlip(
  state: EditorState,
): { flipH: boolean; flipV: boolean } | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) return null;
  return { flipH: Boolean(image.flipH), flipV: Boolean(image.flipV) };
}

/** True when an image is selected and can be flipped. */
export function canFlipSelectedImage(state: EditorState): boolean {
  return getSelectedImageRun(state) !== null;
}

/**
 * Word's Flip Horizontal/Vertical: mirrors the selected image about its
 * vertical or horizontal axis. Repeated flips toggle the mirror state. A no-op
 * when no image is selected.
 */
export function flipSelectedImage(
  state: EditorState,
  axis: "horizontal" | "vertical",
): EditorState {
  const current = getSelectedImageFlip(state);
  if (!current) return state;
  if (axis === "horizontal") {
    return patchSelectedImage(state, (image) => ({
      ...image,
      flipH: !current.flipH,
    }));
  }
  return patchSelectedImage(state, (image) => ({
    ...image,
    flipV: !current.flipV,
  }));
}

/** The transparency (0..1) of the selected image, `null` when none selected. */
export function getSelectedImageTransparency(
  state: EditorState,
): number | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) return null;
  return image.transparency ?? 0;
}

/** True when an image is selected and its transparency can be changed. */
export function canSetSelectedImageTransparency(state: EditorState): boolean {
  return getSelectedImageRun(state) !== null;
}

/**
 * WordCraft's `picture.transparency`: sets the selected image's transparency
 * (0..1). A value at/below zero removes the transparency entirely and a value
 * clamped to 1 makes the picture fully transparent. A no-op when no image is
 * selected.
 */
export function setSelectedImageTransparency(
  state: EditorState,
  transparency: number,
): EditorState {
  if (getSelectedImageRun(state) === null) {
    return state;
  }
  return patchSelectedImage(state, (image) => {
    if (!Number.isFinite(transparency) || transparency <= 0) {
      const { transparency: _removed, ...rest } = image;
      return rest;
    }
    const clamped = Math.min(1, transparency);
    return { ...image, transparency: Math.round(clamped * 1000) / 1000 };
  });
}

/** True when an image is selected and can be reset to its original picture. */
export function canResetSelectedImage(state: EditorState): boolean {
  return getSelectedImageRun(state) !== null;
}

/**
 * WordCraft's `picture.reset` (Word's Reset Picture): restores the selected
 * picture to its original state, discarding every adjustment — source crop,
 * fit/fill mode, picture mask, transparency, border and rotation/flip — while
 * keeping its box size and floating position, exactly as Word keeps the frame.
 * A no-op when no image is selected.
 */
export function resetSelectedImage(state: EditorState): EditorState {
  if (getSelectedImageRun(state) === null) {
    return state;
  }
  return patchSelectedImage(state, (image) => {
    const next: EditorImageRunData = { ...image };
    delete next.crop;
    delete next.cropFit;
    delete next.cropShape;
    delete next.transparency;
    delete next.border;
    delete next.rotation;
    delete next.flipH;
    delete next.flipV;
    delete next.fillMode;
    return next;
  });
}

export function getSelectedImageWrapPreset(
  state: EditorState,
): WrapPreset | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) {
    return null;
  }
  return floatingToWrapPreset(image.floating);
}

export function isSelectedImageFixedPosition(state: EditorState): boolean {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  return isFloatingFixedPosition(image?.floating);
}

/**
 * Applies `updater` to the image data of the currently selected image run,
 * cloning all paragraphs and preserving the selection by paragraph offsets.
 */
function patchSelectedImage(
  state: EditorState,
  updater: (image: EditorImageRunData) => EditorImageRunData,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage || !getRunImage(selectedImage.run)) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const { paragraphIndex, run: targetRun } = selectedImage;

  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }
      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun =>
          run.id === targetRun.id && run.kind === "image"
            ? { ...run, image: updater(run.image) }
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

  const nextParagraphs = paragraphs.map((candidate): EditorParagraphNode => {
    if (
      !candidate.runs.some(
        (run): boolean => run.id === runId && run.kind === "image",
      )
    ) {
      return cloneParagraph(candidate);
    }

    return {
      ...cloneParagraph(candidate),
      runs: candidate.runs.map((run): EditorTextRun => {
        if (run.id !== runId || run.kind !== "image") {
          return cloneRun(run);
        }
        matched = true;
        const image: EditorImageRunData = { ...run.image };
        if (polygon && polygon.length > 0) {
          image.wrapPolygon = polygon;
        } else {
          delete image.wrapPolygon;
        }
        return { ...run, image };
      }),
    };
  });

  if (!matched) {
    return state;
  }

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}

export function getSelectedImageAlt(state: EditorState): string | null {
  const selectedImage = getSelectedImageRun(state);
  const image = selectedImage && getRunImage(selectedImage.run);
  if (!image) {
    return null;
  }

  return image.alt ?? null;
}

export function setSelectedImageAlt(
  state: EditorState,
  alt: string | null,
): EditorState {
  return patchSelectedImage(state, (image) => ({
    ...image,
    alt: alt ?? undefined,
  }));
}

export function getSelectedImageCaption(state: EditorState): string | null {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage || !getRunImage(selectedImage.run)) {
    return null;
  }

  const paragraphs = getParagraphs(state);
  return getImageCaptionText(paragraphs[selectedImage.paragraphIndex + 1]);
}

export function setSelectedImageCaption(
  state: EditorState,
  captionText: string,
  label: string,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage || !getRunImage(selectedImage.run)) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const captionIndex = selectedImage.paragraphIndex + 1;
  const hasCaption =
    captionIndex < paragraphs.length &&
    isImageCaptionParagraph(paragraphs[captionIndex]);
  const nextParagraph = hasCaption
    ? updateImageCaptionParagraph(paragraphs[captionIndex]!, captionText, label)
    : createImageCaptionParagraph(captionText, label, 1);
  if (hasCaption && nextParagraph === paragraphs[captionIndex]) return state;

  const nextParagraphs =
    captionIndex < paragraphs.length &&
    isImageCaptionParagraph(paragraphs[captionIndex])
      ? [
          ...cloneParagraphs(paragraphs.slice(0, captionIndex)),
          nextParagraph,
          ...cloneParagraphs(paragraphs.slice(captionIndex + 1)),
        ]
      : [
          ...cloneParagraphs(paragraphs.slice(0, captionIndex)),
          nextParagraph,
          ...cloneParagraphs(paragraphs.slice(captionIndex)),
        ];
  const renumberedParagraphs = renumberImageCaptionParagraphs(
    nextParagraphs,
    state.document.styles,
  );
  const insertedCaption = renumberedParagraphs[captionIndex] ?? nextParagraph;

  return cloneStateWithParagraphs(
    state,
    renumberedParagraphs,
    withSelection(
      paragraphOffsetToPosition(
        insertedCaption,
        getCaptionSelectionOffset(insertedCaption),
      ),
    ),
  );
}

export function moveSelectedImageToPosition(
  state: EditorState,
  targetPosition: EditorPosition,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const {
    paragraphIndex: sourceIndex,
    offset: sourceOffset,
    run: imageRun,
  } = selectedImage;

  const targetIndex = findParagraphIndex(
    paragraphs,
    targetPosition.paragraphId,
  );
  if (targetIndex < 0) {
    return state;
  }

  const targetParagraph = paragraphs[targetIndex];
  const targetOffsetRaw = positionToParagraphOffset(
    targetParagraph,
    targetPosition,
  );
  const adjustedTargetOffset =
    targetIndex === sourceIndex && targetOffsetRaw > sourceOffset
      ? targetOffsetRaw - 1
      : targetOffsetRaw;

  if (targetIndex === sourceIndex && adjustedTargetOffset === sourceOffset) {
    return state;
  }

  const removeImageFromParagraph = (
    paragraph: EditorParagraphNode,
  ): EditorParagraphNode =>
    buildParagraphFromRuns(paragraph, [
      ...sliceRuns(paragraph, 0, sourceOffset),
      ...sliceRuns(paragraph, sourceOffset + 1, getParagraphLength(paragraph)),
    ]);

  const insertImageIntoParagraph = (
    paragraph: EditorParagraphNode,
    offset: number,
  ): EditorParagraphNode =>
    insertRunsAtOffset(
      paragraph,
      Math.max(0, Math.min(offset, getParagraphLength(paragraph))),
      [
        createEditorStyledRun(
          "\uFFFC",
          getStyleAtOffset(paragraph, offset),
          getRunImage(imageRun),
        ),
      ],
    );

  const nextParagraphs = paragraphs.map(
    (paragraph, index): EditorParagraphNode => {
      if (index === sourceIndex && index === targetIndex) {
        return insertImageIntoParagraph(
          removeImageFromParagraph(paragraph),
          adjustedTargetOffset,
        );
      }

      if (index === sourceIndex) {
        return removeImageFromParagraph(paragraph);
      }

      if (index === targetIndex) {
        return insertImageIntoParagraph(paragraph, adjustedTargetOffset);
      }

      return cloneParagraphs([paragraph])[0]!;
    },
  );

  const insertedParagraph = nextParagraphs[targetIndex];
  const insertedOffset = Math.max(
    0,
    Math.min(adjustedTargetOffset + 1, getParagraphLength(insertedParagraph)),
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(insertedParagraph, insertedOffset)),
  );
}
