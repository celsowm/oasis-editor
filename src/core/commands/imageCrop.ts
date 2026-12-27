import type {
  EditorState,
  EditorImageRunData,
  EditorImageCrop,
  EditorImageCropShape,
} from "@/core/model.js";
import { MIN_IMAGE_PX } from "./imageSize.js";
import { getSelectedImage, patchSelectedImage } from "./imageSelection.js";

/** Crop fractions of the selected image (`a:srcRect`), or `null`. */
export function getSelectedImageCrop(
  state: EditorState,
): EditorImageCrop | null {
  const image = getSelectedImage(state);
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
function applyCrop(
  image: EditorImageRunData,
  update: ImageCropUpdate,
): EditorImageRunData {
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
}

export function setSelectedImageCrop(
  state: EditorState,
  update: ImageCropUpdate,
): EditorState {
  return patchSelectedImage(state, (image) => applyCrop(image, update));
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
  const image = getSelectedImage(state);
  if (!image) {
    return state;
  }
  return setSelectedImageCrop(state, computeImageAspectCrop(image, mode));
}

/** Returns the selected picture's clipping geometry, or `null`. */
export function getSelectedImageCropShape(
  state: EditorState,
): EditorImageCropShape | null {
  const image = getSelectedImage(state);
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
  return patchSelectedImage(state, (image) => ({
    ...applyCrop(image, { crop: computeImageFillCrop(image) }),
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
