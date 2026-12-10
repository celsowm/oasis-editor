/**
 * Page-edge / object-edge snapping for free floating drags (OT-06).
 *
 * Pure geometry: given the moving rectangle, candidate vertical/horizontal
 * guide coordinates and a threshold in the same units, choose the nearest
 * candidate for each axis. The result is an additional delta to apply to the
 * drag, plus the guide line that would be shown. Snapping never accumulates:
 * callers recompute from the drag origin on every pointer sample.
 */

import {
  frameBounds,
  handlePagePoint,
  type ObjectFrame,
  type Rect,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";

/** Snapshot geometry captured once at drag start. */
export interface SnapContext {
  /** Moving object's resolved rect at pointer-down. */
  readonly rect: Rect;
  /** Candidate guide lines in the same coordinate space. */
  readonly targets: SnapTargets;
  /** Page rect, used to size the guide lines. */
  readonly page: Rect;
}

export interface SnapTargets {
  /** Absolute x coordinates (page space). */
  readonly vertical: readonly number[];
  /** Absolute y coordinates (page space). */
  readonly horizontal: readonly number[];
}

export interface SnapResult {
  /** Additional translation that aligns the nearest edge/center. */
  readonly deltaX: number;
  readonly deltaY: number;
  /** Absolute guide x coordinate, when a vertical snap happened. */
  readonly guideX?: number;
  /** Absolute guide y coordinate, when a horizontal snap happened. */
  readonly guideY?: number;
}

/**
 * Axis-aligned bounds of an object's painted frame. Snapshot rects store the
 * unrotated box, so rotated objects must contribute (and snap) through their
 * rotated AABB; otherwise guides align to a box that is not on screen.
 */
export function rotatedSnapRect(rect: Rect, rotationDeg: number): Rect {
  if (!Number.isFinite(rotationDeg) || rotationDeg % 360 === 0) {
    return rect;
  }
  const bounds = frameBounds({
    center: {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    },
    width: rect.width,
    height: rect.height,
    rotationDeg,
  });
  return {
    left: bounds.left,
    top: bounds.top,
    width: bounds.width,
    height: bounds.height,
  };
}

/** Page geometry available from the canvas snapshot. */
export interface SnapPageGeometry extends Rect {
  readonly bodyTop: number;
  readonly bodyBottom: number;
  /** Margin/column text area, when the caller resolved it. */
  readonly contentLeft?: number;
  readonly contentRight?: number;
  /** Distinct column starts/ends on this page, for interior column edges. */
  readonly columnEdges?: readonly number[];
}

/** One painted floating occurrence, with its unrotated snapshot box. */
export interface SnapObjectGeometry {
  readonly rect: Rect;
  readonly rotationDeg?: number;
}

/**
 * Builds drag snapping candidates from page edges plus the other floating
 * objects on the same page. Each object contributes its painted rotated bounds
 * (left/center/right and top/middle/bottom), so guides match what is on screen.
 */
export function buildSnapContext(
  page: SnapPageGeometry,
  moving: SnapObjectGeometry,
  others: readonly SnapObjectGeometry[],
): SnapContext {
  const bounds = others.map((other): Rect =>
    rotatedSnapRect(other.rect, other.rotationDeg ?? 0),
  );
  const contentEdges =
    page.contentLeft !== undefined &&
    page.contentRight !== undefined &&
    Number.isFinite(page.contentLeft) &&
    Number.isFinite(page.contentRight)
      ? [
          page.contentLeft,
          page.contentLeft + (page.contentRight - page.contentLeft) / 2,
          page.contentRight,
        ]
      : [];
  return {
    rect: rotatedSnapRect(moving.rect, moving.rotationDeg ?? 0),
    targets: {
      vertical: [
        page.left,
        page.left + page.width / 2,
        page.left + page.width,
        ...contentEdges,
        ...(page.columnEdges ?? []),
        ...bounds.flatMap((other): number[] => [
          other.left,
          other.left + other.width / 2,
          other.left + other.width,
        ]),
      ],
      horizontal: [
        page.top,
        page.bodyTop,
        page.top + page.height / 2,
        page.bodyBottom,
        page.top + page.height,
        ...bounds.flatMap((other): number[] => [
          other.top,
          other.top + other.height / 2,
          other.top + other.height,
        ]),
      ],
    },
    page: {
      left: page.left,
      top: page.top,
      width: page.width,
      height: page.height,
    },
  };
}

const NO_SNAP: SnapResult = Object.freeze({ deltaX: 0, deltaY: 0 });

interface AxisMatch {
  delta: number;
  guide: number;
}

function nearest(
  movingLines: readonly number[],
  targets: readonly number[],
  threshold: number,
): AxisMatch | null {
  let best: AxisMatch | null = null;
  for (const line of movingLines) {
    for (const target of targets) {
      if (!Number.isFinite(line) || !Number.isFinite(target)) continue;
      const delta = target - line;
      if (Math.abs(delta) > threshold) continue;
      // Strictly smaller wins; equal distances keep the earlier line/target,
      // which keeps the behaviour deterministic for overlapping candidates.
      if (!best || Math.abs(delta) < Math.abs(best.delta)) {
        best = { delta, guide: target };
      }
    }
  }
  return best;
}

/**
 * Snaps a moving rectangle to the nearest candidate lines.
 *
 * The moving lines are the left/center/right edges and top/middle/bottom
 * edges, so a centered object can snap to a center guide. A non-positive or
 * non-finite threshold disables snapping.
 */
export function snapRect(
  rect: Rect,
  targets: SnapTargets,
  threshold: number,
): SnapResult {
  if (!Number.isFinite(threshold) || threshold <= 0) {
    return NO_SNAP;
  }
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    return NO_SNAP;
  }

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const x = nearest(
    [rect.left, centerX, rect.left + rect.width],
    targets.vertical,
    threshold,
  );
  const y = nearest(
    [rect.top, centerY, rect.top + rect.height],
    targets.horizontal,
    threshold,
  );
  if (!x && !y) {
    return NO_SNAP;
  }
  return {
    deltaX: x?.delta ?? 0,
    deltaY: y?.delta ?? 0,
    ...(x ? { guideX: x.guide } : {}),
    ...(y ? { guideY: y.guide } : {}),
  };
}

/** Result of snapping the dragged resize handle: the adjusted page-space delta. */
export interface ResizeSnapResult {
  readonly x: number;
  readonly y: number;
  readonly guideX?: number;
  readonly guideY?: number;
}

/**
 * Snaps a resize handle to the nearest guide (OT-06).
 *
 * `startFrame` is the object's page-space frame at pointer-down and `delta` is
 * the page-space pointer displacement. The moving handle point is aligned to
 * the nearest vertical/horizontal candidate, so the resulting size change also
 * moves the opposite edge exactly as an unsnapped resize would. Rotated frames
 * are left untouched: their handle tracks an angled edge and axis-aligned
 * guides would fight the rotation the user is about to apply.
 */
export function snapResizeDelta(
  startFrame: ObjectFrame,
  direction: ResizeHandleDirection,
  delta: { readonly x: number; readonly y: number },
  targets: SnapTargets,
  threshold: number,
): ResizeSnapResult {
  if (
    !Number.isFinite(threshold) ||
    threshold <= 0 ||
    !Number.isFinite(delta.x) ||
    !Number.isFinite(delta.y) ||
    !Number.isFinite(startFrame.rotationDeg) ||
    startFrame.rotationDeg % 360 !== 0
  ) {
    return { x: delta.x, y: delta.y };
  }
  const anchor = handlePagePoint(startFrame, direction);
  const x = nearest([anchor.x + delta.x], targets.vertical, threshold);
  const y = nearest([anchor.y + delta.y], targets.horizontal, threshold);
  return {
    x: delta.x + (x?.delta ?? 0),
    y: delta.y + (y?.delta ?? 0),
    ...(x ? { guideX: x.guide } : {}),
    ...(y ? { guideY: y.guide } : {}),
  };
}
