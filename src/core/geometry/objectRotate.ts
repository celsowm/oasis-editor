/**
 * Pure rotation gesture solver (Object Transform 2.0, OT-03).
 *
 * The pointer's bearing is measured against the object's true pivot and the
 * *change* in bearing is accumulated, so the gesture starts from the object's
 * current angle instead of jumping to the absolute pointer bearing. Bearing
 * changes are unwrapped with `normalizeAngleDelta`, which keeps a full
 * revolution monotonic across the 0°/360° seam.
 *
 * Samples closer to the pivot than the dead zone produce no reliable bearing;
 * they are ignored instead of snapping the object to a random angle.
 *
 * Shift snapping is applied to the reported angle only, so releasing Shift
 * resumes the continuous gesture immediately (accumulated state never
 * disappears).
 *
 * See docs/object-transform-wordcraft-parity-plan.md §3.3.
 */

import {
  normalizeAngleDelta,
  normalizeDegrees,
  type ObjectFrame,
  type PagePoint,
} from "./objectTransform.js";

/** Pointer samples within this radius of the pivot cannot produce a bearing. */
export const DEFAULT_ROTATION_DEAD_ZONE_PX = 4;

export interface RotationGestureOptions {
  /** Overrides {@link DEFAULT_ROTATION_DEAD_ZONE_PX}. */
  readonly deadZonePx?: number;
}

export interface RotationUpdateOptions {
  /** Snap increment in degrees (Shift); `0`/absent keeps continuous angles. */
  readonly snapDegrees?: number;
}

export interface RotationGestureState {
  /** Initial frame; the center is the pivot and the angle is the base angle. */
  readonly frame: ObjectFrame;
  readonly deadZonePx: number;
  /** Bearing captured when the pointer first left the dead zone. */
  readonly anchorBearingDeg: number | null;
  /** Last accepted bearing, used to accumulate the shortest signed delta. */
  readonly previousBearingDeg: number | null;
  /** Unwrapped rotation accumulated since the anchor, in degrees. */
  readonly accumulatedDeg: number;
}

export interface RotationGestureResult {
  readonly state: RotationGestureState;
  /** Angle to preview/commit, normalized into `[0, 360)`. */
  readonly rotationDeg: number;
}

/** Bearing of `pointer` around `center`: 0° is north, clockwise positive. */
export function pointerBearingDegrees(
  center: PagePoint,
  pointer: PagePoint,
): number {
  const dx = pointer.x - center.x;
  const dy = pointer.y - center.y;
  return normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI);
}

function radiusAround(center: PagePoint, pointer: PagePoint): number | null {
  const dx = pointer.x - center.x;
  const dy = pointer.y - center.y;
  const radius = Math.hypot(dx, dy);
  return Number.isFinite(radius) ? radius : null;
}

function resolveDeadZone(options: RotationGestureOptions): number {
  const value = options.deadZonePx;
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return DEFAULT_ROTATION_DEAD_ZONE_PX;
  }
  return value;
}

/**
 * Captures the pivot and base angle at pointer-down. A pointer already inside
 * the dead zone starts unanchored; the first update outside the zone anchors
 * the gesture without rotating.
 */
export function beginRotationGesture(
  frame: ObjectFrame,
  pointer: PagePoint,
  options: RotationGestureOptions = {},
): RotationGestureState {
  const deadZonePx = resolveDeadZone(options);
  const radius = radiusAround(frame.center, pointer);
  const bearing =
    radius !== null && radius > deadZonePx
      ? pointerBearingDegrees(frame.center, pointer)
      : null;
  return {
    frame,
    deadZonePx,
    anchorBearingDeg: bearing,
    previousBearingDeg: bearing,
    accumulatedDeg: 0,
  };
}

/** Angle contributed by the accumulated rotation, with optional snapping. */
export function rotationGestureAngle(
  state: RotationGestureState,
  options: RotationUpdateOptions = {},
): number {
  const raw = state.frame.rotationDeg + state.accumulatedDeg;
  const snap = options.snapDegrees;
  const snapped =
    snap !== undefined && Number.isFinite(snap) && snap > 0
      ? Math.round(raw / snap) * snap
      : raw;
  return normalizeDegrees(snapped);
}

/**
 * Folds one pointer sample into the gesture.
 *
 * The frame and the accumulated value are immutable: callers keep the latest
 * state to feed the next sample, while the returned angle is what the object
 * should preview. Samples inside the dead zone return the previous angle.
 */
export function updateRotationGesture(
  state: RotationGestureState,
  pointer: PagePoint,
  options: RotationUpdateOptions = {},
): RotationGestureResult {
  const radius = radiusAround(state.frame.center, pointer);
  if (radius === null || radius < state.deadZonePx) {
    return { state, rotationDeg: rotationGestureAngle(state, options) };
  }

  const bearing = pointerBearingDegrees(state.frame.center, pointer);
  const previous = state.previousBearingDeg;
  const nextState: RotationGestureState =
    previous === null
      ? {
          ...state,
          anchorBearingDeg: bearing,
          previousBearingDeg: bearing,
        }
      : {
          ...state,
          previousBearingDeg: bearing,
          accumulatedDeg:
            state.accumulatedDeg + normalizeAngleDelta(bearing - previous),
        };

  return {
    state: nextState,
    rotationDeg: rotationGestureAngle(nextState, options),
  };
}
