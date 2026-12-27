import type { EditorState, EditorImageRunData } from "@/core/model.js";
import { PX_PER_CM } from "@/core/units.js";
import {
  handleSignVector,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";
import {
  shiftFloatingOffsets,
  topLeftShiftForResize,
} from "./floatingResize.js";
import { getSelectedImage, patchSelectedImage } from "./imageSelection.js";

export const MIN_IMAGE_PX = 24;

export interface ResizeImageOptions {
  /** The dragged handle; controls which edge stays fixed. Defaults to `se`. */
  handleDirection?: ResizeHandleDirection;
  /** Page-space center displacement reported by the rotation-aware solver. */
  centerShift?: { x: number; y: number };
  /**
   * Total size change since the gesture captured its starting frame. A live
   * resize session re-applies the absolute size on every pointer move, so the
   * command cannot derive this from the (already resized) current image without
   * accumulating top-left drift. Absent, it falls back to current-vs-next.
   */
  widthDelta?: number;
  heightDelta?: number;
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
      ? Math.max(MIN_IMAGE_PX, width)
      : image.width;
    const nextHeight = Number.isFinite(height)
      ? Math.max(MIN_IMAGE_PX, height)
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
    const widthDelta = options.widthDelta ?? nextWidth - image.width;
    const heightDelta = options.heightDelta ?? nextHeight - image.height;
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

/** Displayed size of the selected image, in centimetres, or `null`. */
export function getSelectedImageSizeCm(
  state: EditorState,
): { width: number; height: number } | null {
  const image = getSelectedImage(state);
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
  const image = getSelectedImage(state);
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
  const image = getSelectedImage(state);
  if (!image || !Number.isFinite(cm) || cm <= 0) {
    return state;
  }
  const nextHeight = Math.max(MIN_IMAGE_PX, Math.round(cm * PX_PER_CM));
  const ratio = image.width / image.height;
  return resizeSelectedImage(state, nextHeight * ratio, nextHeight);
}
