/**
 * Floating-offset adjustment shared by image and text-box resize (OT-03).
 *
 * The stored `positionH`/`positionV` values address the *unrotated* frame's
 * top-left in page space, while the rotation-aware solver
 * (`core/geometry/objectResize`) reports how far the frame's *center* moved to
 * keep the opposite feature fixed. Converting between the two is one
 * subtraction of half the size delta:
 *
 * ```text
 * ΔtopLeft = Δcenter − (Δwidth / 2, Δheight / 2)
 * ```
 *
 * Unrotated handles collapse back to the historical behaviour (west/north
 * offsets move by the full delta, east/south ones do not move), and aligned
 * axes are fixed by their alignment, so they are never offset.
 */

import { EMU_PER_PX } from "@/core/units.js";
import type { EditorImageFloatingLayout } from "@/core/model.js";

/** Page-space displacement of the frame center for the given size change. */
export interface CenterShift {
  readonly x: number;
  readonly y: number;
}

/**
 * Converts a center shift into the offset change of the unrotated top-left.
 */
export function topLeftShiftForResize(
  centerShift: CenterShift,
  widthDelta: number,
  heightDelta: number,
): CenterShift {
  return {
    x: centerShift.x - widthDelta / 2,
    y: centerShift.y - heightDelta / 2,
  };
}

/**
 * Moves the stored floating offsets by a page-space delta (logical CSS px).
 * Returns the input unchanged when both deltas are zero or the object is not
 * floating.
 */
export function shiftFloatingOffsets(
  floating: EditorImageFloatingLayout,
  deltaX: number,
  deltaY: number,
): EditorImageFloatingLayout {
  if (deltaX === 0 && deltaY === 0) {
    return floating;
  }
  let next = floating;

  if (deltaX !== 0) {
    const h = floating.positionH;
    if (!h?.align) {
      next = {
        ...next,
        positionH: {
          ...(h ?? {}),
          offset: (h?.offset ?? 0) + deltaX * EMU_PER_PX,
        },
      };
    }
  }

  if (deltaY !== 0) {
    // Read the possibly-updated object so both axes survive the spread.
    const v = next.positionV;
    if (!v?.align) {
      next = {
        ...next,
        positionV: {
          ...(v ?? {}),
          offset: (v?.offset ?? 0) + deltaY * EMU_PER_PX,
        },
      };
    }
  }

  return next;
}
