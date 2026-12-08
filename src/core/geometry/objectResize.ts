/**
 * Pure local-axis resize solver (Object Transform 2.0, OT-01).
 *
 * Resizing projects the pointer delta into the object's local axes, solves the
 * next width/height (with optional aspect lock and min/max bounds) and shifts
 * the center so the opposite handle/edge stays fixed in page space. The result
 * is computed from the *original* frame on every call, so repeated preview
 * updates never accumulate rounding.
 *
 * See docs/object-transform-wordcraft-parity-plan.md §3.2.
 */

import {
  handleSignVector,
  normalizeDegrees,
  rotateVec,
  toDegrees,
  toRadians,
  type LocalPoint,
  type ObjectFrame,
  type ResizeHandleDirection,
  type Vec2,
} from "@/core/geometry/objectTransform.js";

/** CSS cursor classes for handle directions, indexed by 45° steps. */
export type ResizeCursor =
  "ew-resize" | "nwse-resize" | "ns-resize" | "nesw-resize";

const RESIZE_CURSORS: readonly ResizeCursor[] = [
  "ew-resize",
  "nwse-resize",
  "ns-resize",
  "nesw-resize",
];

/** Lower bound used when a caller does not supply one. */
export const DEFAULT_MIN_FRAME_SIZE_PX = 1;

export interface FrameResizeOptions {
  /** Grabbed handle. */
  handle: ResizeHandleDirection;
  /** Pointer delta in page space (screen delta divided by zoom). */
  deltaPage: Vec2;
  /** Corner handles keep the frame's original aspect ratio when true. */
  preserveAspectRatio?: boolean;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Clamps a dimension between bounds. The minimum wins when `max < min`, so a
 * conflicting policy never produces a negative or inverted size.
 */
function clampSize(
  value: number,
  min: number,
  max: number | undefined,
): number {
  const upper =
    max === undefined || !Number.isFinite(max) ? value : Math.min(value, max);
  return Math.max(min, upper);
}

function clampScale(scale: number, minScale: number, maxScale: number): number {
  return Math.max(minScale, Math.min(scale, maxScale));
}

/**
 * Screen-direction cursor for a handle at the frame's current angle.
 * The active local direction is rotated into page space and quantized modulo
 * 180° into the four CSS resize classes. Corner handles therefore behave as
 * 45° diagonals in local space, consistent with the solver.
 */
export function cursorForHandle(
  frame: ObjectFrame,
  handle: ResizeHandleDirection,
): ResizeCursor {
  const sign = handleSignVector(handle);
  const rotated = rotateVec(
    { x: sign.x, y: sign.y },
    toRadians(normalizeDegrees(frame.rotationDeg)),
  );
  const angle =
    ((toDegrees(Math.atan2(rotated.y, rotated.x)) % 180) + 180) % 180;
  const index = Math.round(angle / 45) % RESIZE_CURSORS.length;
  return RESIZE_CURSORS[index]!;
}

/**
 * Resizes `frame` from a grabbed handle and a page-space pointer delta.
 *
 * Invariants for freely positioned objects:
 * - the opposite handle or edge midpoint stays fixed in page space;
 * - aspect-locked corners project the pointer onto the aspect diagonal;
 * - changes to an inactive dimension (aspect coupling) are symmetric, so the
 *   center does not drift along that axis;
 * - rotation, flips and the inactive dimension bounds are preserved.
 */
export function resizeFrame(
  frame: ObjectFrame,
  options: FrameResizeOptions,
): ObjectFrame {
  const minWidth = Math.max(
    DEFAULT_MIN_FRAME_SIZE_PX,
    finiteOr(
      options.minWidth ?? DEFAULT_MIN_FRAME_SIZE_PX,
      DEFAULT_MIN_FRAME_SIZE_PX,
    ),
  );
  const minHeight = Math.max(
    DEFAULT_MIN_FRAME_SIZE_PX,
    finiteOr(
      options.minHeight ?? DEFAULT_MIN_FRAME_SIZE_PX,
      DEFAULT_MIN_FRAME_SIZE_PX,
    ),
  );
  const maxWidth = options.maxWidth;
  const maxHeight = options.maxHeight;

  const baseWidth = Math.max(
    DEFAULT_MIN_FRAME_SIZE_PX,
    finiteOr(frame.width, DEFAULT_MIN_FRAME_SIZE_PX),
  );
  const baseHeight = Math.max(
    DEFAULT_MIN_FRAME_SIZE_PX,
    finiteOr(frame.height, DEFAULT_MIN_FRAME_SIZE_PX),
  );

  const rotationRad = toRadians(normalizeDegrees(frame.rotationDeg));
  const deltaPage = {
    x: finiteOr(options.deltaPage.x, 0),
    y: finiteOr(options.deltaPage.y, 0),
  };
  const localDelta = rotateVec(deltaPage, -rotationRad);

  const sign = handleSignVector(options.handle);
  const activeX = sign.x !== 0;
  const activeY = sign.y !== 0;

  const rawWidth = activeX ? baseWidth + localDelta.x * sign.x : baseWidth;
  const rawHeight = activeY ? baseHeight + localDelta.y * sign.y : baseHeight;

  let width = baseWidth;
  let height = baseHeight;

  if (options.preserveAspectRatio) {
    // Project the requested size onto the aspect-constrained diagonal
    // (least-squares: s = (rawW·W + rawH·H) / (W² + H²)), then clamp the scale
    // so both dimensions respect their bounds together.
    const projectedScale =
      activeX && activeY
        ? (rawWidth * baseWidth + rawHeight * baseHeight) /
          (baseWidth * baseWidth + baseHeight * baseHeight)
        : activeX
          ? rawWidth / baseWidth
          : activeY
            ? rawHeight / baseHeight
            : 1;

    const minScale = Math.max(minWidth / baseWidth, minHeight / baseHeight);
    const maxScale = Math.min(
      maxWidth === undefined || !Number.isFinite(maxWidth)
        ? Number.POSITIVE_INFINITY
        : maxWidth / baseWidth,
      maxHeight === undefined || !Number.isFinite(maxHeight)
        ? Number.POSITIVE_INFINITY
        : maxHeight / baseHeight,
    );
    const scale = clampScale(finiteOr(projectedScale, 1), minScale, maxScale);
    width = baseWidth * scale;
    height = baseHeight * scale;
  } else {
    width = activeX ? clampSize(rawWidth, minWidth, maxWidth) : baseWidth;
    height = activeY ? clampSize(rawHeight, minHeight, maxHeight) : baseHeight;
  }

  // Preserve the opposite feature. Only the actively dragged axes move the
  // center; a coupled dimension grows or shrinks symmetrically around it.
  const activeDeltaX = activeX ? width - baseWidth : 0;
  const activeDeltaY = activeY ? height - baseHeight : 0;
  const shiftLocal: LocalPoint = {
    x: (sign.x * activeDeltaX) / 2,
    y: (sign.y * activeDeltaY) / 2,
  };
  const shiftPage = rotateVec(shiftLocal, rotationRad);

  return {
    ...frame,
    center: {
      x: frame.center.x + shiftPage.x,
      y: frame.center.y + shiftPage.y,
    },
    width,
    height,
  };
}
