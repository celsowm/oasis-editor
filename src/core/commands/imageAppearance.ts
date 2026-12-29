import type {
  EditorState,
  EditorImageRunData,
  EditorImageBorder,
  EditorLineDash,
} from "@/core/model.js";
import { normalizeDegrees } from "@/core/geometry/objectTransform.js";
import { getSelectedImageRun } from "./imageSelection.js";
import { getSelectedImage, patchSelectedImage } from "./imageSelection.js";

/** Outline of the selected image (`pic:spPr/a:ln`), or `null`. */
export function getSelectedImageBorder(
  state: EditorState,
): EditorImageBorder | null {
  const image = getSelectedImage(state);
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
  const normalized = normalizeDegrees(rotation);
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
  const image = getSelectedImage(state);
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
  const image = getSelectedImage(state);
  if (!image) return state;
  const delta = direction === "right" ? -stepDegrees : stepDegrees;
  const nextRotation = normalizeRotation((image.rotation ?? 0) + delta);
  return patchSelectedImage(state, (image) => ({
    ...image,
    rotation: nextRotation,
  }));
}

/** The flip state of the selected image (`null` when none is selected). */
export function getSelectedImageFlip(
  state: EditorState,
): { flipH: boolean; flipV: boolean } | null {
  const image = getSelectedImage(state);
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
  const image = getSelectedImage(state);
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

export function getSelectedImageAlt(state: EditorState): string | null {
  const image = getSelectedImage(state);
  if (!image) {
    return null;
  }

  return image.alt ?? null;
}

export function setSelectedImageAlt(
  state: EditorState,
  alt: string | null,
): EditorState {
  return patchSelectedImage(state, (image) => {
    const trimmed = alt?.trim();
    if (!trimmed) {
      const { alt: _removed, ...rest } = image;
      return rest;
    }
    const { decorative: _decorative, ...rest } = image;
    return { ...rest, alt: trimmed };
  });
}

/** Whether the selected image is marked decorative (`adec:decorative`). */
export function getSelectedImageDecorative(state: EditorState): boolean | null {
  const image = getSelectedImage(state);
  if (!image) return null;
  return Boolean(image.decorative);
}

/**
 * Marks the selected image as decorative or restores it as informative. A
 * decorative drawing is ignored by assistive technology, so any existing alt
 * text is removed; clearing the flag leaves the image ready for new alt text.
 */
export function setSelectedImageDecorative(
  state: EditorState,
  decorative: boolean,
): EditorState {
  if (getSelectedImageRun(state) === null) return state;
  return patchSelectedImage(state, (image) => {
    if (!decorative) {
      const { decorative: _removed, ...rest } = image;
      return rest;
    }
    const { alt: _alt, ...rest } = image;
    return { ...rest, decorative: true };
  });
}
