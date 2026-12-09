/**
 * Transformed wrap-contour helpers (Object Transform 2.0, OT-01).
 *
 * A contour is stored as fractional points (0..1) relative to the object's
 * unrotated bounding box, mirroring OOXML `wp:wrapPolygon`. Mapping applies
 * the frame flips, scale, rotation and translation, retaining the polygon
 * instead of falling back to an axis-aligned box when the object is rotated.
 *
 * Scanline intersection and polygon validity live in the wrapping phase
 * (OT-05); this module only provides the geometry contract.
 *
 * See docs/object-transform-wordcraft-parity-plan.md §6.
 */

import {
  localToPage,
  type ObjectFrame,
  type PagePoint,
  type Rect,
} from "@/core/geometry/objectTransform.js";

/** Fractional contour point: origin at the object's top-left, 0..1. */
export interface ContourPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Maps one fractional contour point into page space.
 *
 * Flips mirror the content, so a horizontally flipped object maps `u` to
 * `1 - u` before scaling. Frame geometry itself is unaffected by flips.
 */
export function contourPointToPage(
  frame: ObjectFrame,
  point: ContourPoint,
): PagePoint {
  const u = frame.flipX ? 1 - point.x : point.x;
  const v = frame.flipY ? 1 - point.y : point.y;
  return localToPage(frame, {
    x: (u - 0.5) * frame.width,
    y: (v - 0.5) * frame.height,
  });
}

export function contourToPage(
  frame: ObjectFrame,
  points: readonly ContourPoint[],
): PagePoint[] {
  return points.map((point): PagePoint => contourPointToPage(frame, point));
}

/**
 * Deterministic validity guard for a mapped contour (OT-05).
 *
 * A usable contour needs at least three finite points and a non-zero signed
 * area. Malformed or degenerate polygons must fall back to the object's
 * rotated bounds so text never flows through an invalid outline.
 */
export function isValidContour(points: readonly PagePoint[]): boolean {
  if (points.length < 3) return false;
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    if (!Number.isFinite(current.x) || !Number.isFinite(current.y)) {
      return false;
    }
    area += current.x * next.y - next.x * current.y;
  }
  return Number.isFinite(area) && Math.abs(area) > 1e-6;
}

/** Axis-aligned envelope of mapped contour points; empty input yields zero. */
export function contourBounds(points: readonly PagePoint[]): Rect {
  if (points.length === 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    if (point.x < left) left = point.x;
    if (point.y < top) top = point.y;
    if (point.x > right) right = point.x;
    if (point.y > bottom) bottom = point.y;
  }
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
}
