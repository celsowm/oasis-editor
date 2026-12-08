/**
 * Pure object-transform geometry (Object Transform 2.0, OT-01).
 *
 * Single, browser-free contract shared by selection overlays, canvas painting,
 * hit testing, layout wrapping, gesture solvers and import/export adapters.
 * All values are document logical CSS pixels (96 dpi, Y down), with rotation
 * measured clockwise. Zoom, scroll and device pixel ratio belong to the view
 * transform and never appear here.
 *
 * Convention: a frame is an unrotated rectangle around a center. The frame's
 * four corners and eight handles derive from it; `flipX`/`flipY` mirror the
 * *content* (image, contour) and never move the frame quad or its handles.
 *
 * See docs/object-transform-wordcraft-parity-plan.md §3.1.
 */

/** A point in any of the document's point spaces. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/** A point in the object's local space, centered on the frame. */
export type LocalPoint = Vec2;

/** A point in page space, the canonical layout coordinate system. */
export type PagePoint = Vec2;

/** Frame quad in page space: top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [PagePoint, PagePoint, PagePoint, PagePoint];

/** Axis-aligned rectangle in page space. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Canonical placed frame. Keep this unrotated form for persistence (OOXML
 * `wp:extent` plus `a:xfrm/@rot`); never persist the rotated bounding box.
 */
export interface ObjectFrame {
  readonly center: Vec2;
  readonly width: number;
  readonly height: number;
  /** Clockwise rotation in degrees (Y-down). Fractional values are kept. */
  readonly rotationDeg: number;
  /** Mirrors content horizontally; does not affect the frame quad. */
  readonly flipX?: boolean;
  /** Mirrors content vertically; does not affect the frame quad. */
  readonly flipY?: boolean;
}

export type ResizeHandleDirection =
  "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** Handle order used by the selection overlay, clockwise from top-left. */
export const RESIZE_HANDLE_DIRECTIONS: readonly ResizeHandleDirection[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

export function vec2(x = 0, y = 0): Vec2 {
  return { x, y };
}

export function addVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function subVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scaleVec(point: Vec2, factor: number): Vec2 {
  return { x: point.x * factor, y: point.y * factor };
}

export function dotVec(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Rotates a vector clockwise by `radians` in the Y-down coordinate system.
 * `R(θ) = [[cosθ, -sinθ], [sinθ, cosθ]]`, matching CSS `rotate()`.
 */
export function rotateVec(point: Vec2, radians: number): Vec2 {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

/** Normalizes degrees into `[0, 360)`. Non-finite input yields `0`. */
export function normalizeDegrees(degrees: number): number {
  if (!Number.isFinite(degrees)) {
    return 0;
  }
  return ((degrees % 360) + 360) % 360;
}

/**
 * Collapses an angle difference to the shortest signed rotation in
 * `(-180, 180]`. Used to accumulate bearing changes without jumps at 0/360.
 */
export function normalizeAngleDelta(degrees: number): number {
  if (!Number.isFinite(degrees)) {
    return 0;
  }
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function frameRotationRadians(frame: ObjectFrame): number {
  return toRadians(normalizeDegrees(frame.rotationDeg));
}

/** Forward map: `p = C + R·q`. */
export function localToPage(frame: ObjectFrame, point: LocalPoint): PagePoint {
  const rotated = rotateVec(point, frameRotationRadians(frame));
  return { x: frame.center.x + rotated.x, y: frame.center.y + rotated.y };
}

/** Inverse map: `q = Rᵀ(p - C)`. */
export function pageToLocal(frame: ObjectFrame, point: PagePoint): LocalPoint {
  const relative = subVec(point, frame.center);
  return rotateVec(relative, -frameRotationRadians(frame));
}

/** Local corners in TL, TR, BR, BL order (centered local coordinates). */
export function frameLocalCorners(
  frame: ObjectFrame,
): readonly [LocalPoint, LocalPoint, LocalPoint, LocalPoint] {
  const halfWidth = frame.width / 2;
  const halfHeight = frame.height / 2;
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
}

/** Frame corners in page space, TL, TR, BR, BL. */
export function frameQuad(frame: ObjectFrame): Quad {
  const [topLeft, topRight, bottomRight, bottomLeft] = frameLocalCorners(frame);
  return [
    localToPage(frame, topLeft),
    localToPage(frame, topRight),
    localToPage(frame, bottomRight),
    localToPage(frame, bottomLeft),
  ];
}

/** Axis-aligned envelope of a quad. */
export function quadBounds(quad: Quad): Rect {
  const xs = quad.map((point): number => point.x);
  const ys = quad.map((point): number => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
}

/** Axis-aligned envelope of the rotated frame. */
export function frameBounds(frame: ObjectFrame): Rect {
  return quadBounds(frameQuad(frame));
}

/** Rotated handle sign in local axes: a corner is (±1, ±1), an edge has a 0. */
export function handleSignVector(direction: ResizeHandleDirection): {
  readonly x: -1 | 0 | 1;
  readonly y: -1 | 0 | 1;
} {
  const x: -1 | 0 | 1 = direction.includes("e")
    ? 1
    : direction.includes("w")
      ? -1
      : 0;
  const y: -1 | 0 | 1 = direction.includes("s")
    ? 1
    : direction.includes("n")
      ? -1
      : 0;
  return { x, y };
}

/** Handle position in centered local coordinates. */
export function handleLocalPoint(
  frame: ObjectFrame,
  direction: ResizeHandleDirection,
): LocalPoint {
  const sign = handleSignVector(direction);
  return {
    x: (sign.x * frame.width) / 2,
    y: (sign.y * frame.height) / 2,
  };
}

/** Handle position in page space. */
export function handlePagePoint(
  frame: ObjectFrame,
  direction: ResizeHandleDirection,
): PagePoint {
  return localToPage(frame, handleLocalPoint(frame, direction));
}

/**
 * Rotation knob position: along local north, offset beyond the top edge.
 * The offset is expressed in client pixels so the knob stays screen-constant
 * while keeping its local direction under rotation.
 */
export function rotationKnobPagePoint(
  frame: ObjectFrame,
  offsetPx: number,
): PagePoint {
  const offset = Number.isFinite(offsetPx) ? offsetPx : 0;
  return localToPage(frame, { x: 0, y: -(frame.height / 2 + offset) });
}

/** True when the two frames describe the same placement within tolerance. */
export function sameFrame(
  a: ObjectFrame,
  b: ObjectFrame,
  tolerance = 1e-9,
): boolean {
  return (
    Math.abs(a.center.x - b.center.x) <= tolerance &&
    Math.abs(a.center.y - b.center.y) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance &&
    Math.abs(normalizeAngleDelta(a.rotationDeg - b.rotationDeg)) <= tolerance &&
    (a.flipX ?? false) === (b.flipX ?? false) &&
    (a.flipY ?? false) === (b.flipY ?? false)
  );
}
