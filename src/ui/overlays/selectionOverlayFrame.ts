/**
 * Adapter from the selection overlay's surface-relative box to the canonical
 * object frame (Object Transform 2.0, OT-02).
 *
 * The overlay box is the *unrotated* rect; rotation is applied around its
 * center by CSS. Expressing it as an `ObjectFrame` lets handles, cursors and
 * future gestures share `core/geometry` instead of re-deriving trigonometry.
 */
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";

export interface SelectionOverlayBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function selectionOverlayFrame(
  box: SelectionOverlayBox,
  rotationDeg = 0,
): ObjectFrame {
  return {
    center: {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    },
    width: box.width,
    height: box.height,
    rotationDeg,
  };
}
