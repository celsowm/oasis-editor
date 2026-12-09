/**
 * OT-03 pure rotation gesture solver: bearing changes accumulate from the
 * object's current angle, never from the absolute pointer bearing.
 */
import { describe, expect, it } from "vitest";
import {
  beginRotationGesture,
  pointerBearingDegrees,
  rotationGestureAngle,
  updateRotationGesture,
} from "@/core/geometry/objectRotate.js";
import type { ObjectFrame, PagePoint } from "@/core/geometry/objectTransform.js";

const CENTER: PagePoint = { x: 100, y: 100 };

function frame(rotationDeg = 0): ObjectFrame {
  return { center: CENTER, width: 200, height: 100, rotationDeg };
}

function pointAtBearing(bearingDeg: number, radius = 60): PagePoint {
  const radians = (bearingDeg * Math.PI) / 180;
  return {
    x: CENTER.x + Math.sin(radians) * radius,
    y: CENTER.y - Math.cos(radians) * radius,
  };
}

describe("pointerBearingDegrees", () => {
  it("maps the compass to 0/90/180/270", () => {
    expect(pointerBearingDegrees(CENTER, { x: 100, y: 40 })).toBeCloseTo(0, 9);
    expect(pointerBearingDegrees(CENTER, { x: 160, y: 100 })).toBeCloseTo(90, 9);
    expect(pointerBearingDegrees(CENTER, { x: 100, y: 160 })).toBeCloseTo(180, 9);
    expect(pointerBearingDegrees(CENTER, { x: 40, y: 100 })).toBeCloseTo(270, 9);
  });
});

describe("beginRotationGesture + updateRotationGesture", () => {
  it("keeps the current angle when the pointer does not move", () => {
    const state = beginRotationGesture(frame(30), pointAtBearing(0));
    const result = updateRotationGesture(state, pointAtBearing(0));
    expect(result.rotationDeg).toBeCloseTo(30, 9);
    expect(result.state.accumulatedDeg).toBe(0);
  });

  it("rotates by the bearing change, not by the absolute bearing", () => {
    const state = beginRotationGesture(frame(30), pointAtBearing(0));
    expect(updateRotationGesture(state, pointAtBearing(90)).rotationDeg).toBeCloseTo(
      120,
      9,
    );
  });

  it("accumulates a full revolution without a seam jump", () => {
    let state = beginRotationGesture(frame(0), pointAtBearing(0));
    for (let bearing = 10; bearing <= 360; bearing += 10) {
      const result = updateRotationGesture(state, pointAtBearing(bearing % 360));
      state = result.state;
    }
    expect(state.accumulatedDeg).toBeCloseTo(360, 9);
    expect(rotationGestureAngle(state)).toBeCloseTo(0, 9);
  });

  it("accumulates the shortest signed delta across 350° → 10°", () => {
    const state = beginRotationGesture(frame(0), pointAtBearing(350));
    const result = updateRotationGesture(state, pointAtBearing(10));
    expect(result.state.accumulatedDeg).toBeCloseTo(20, 9);
    expect(result.rotationDeg).toBeCloseTo(20, 9);
  });

  it("snaps to the increment while Shift is held and resumes when released", () => {
    let state = beginRotationGesture(frame(0), pointAtBearing(0));
    let result = updateRotationGesture(state, pointAtBearing(11), {
      snapDegrees: 15,
    });
    expect(result.rotationDeg).toBeCloseTo(15, 9);
    state = result.state;
    result = updateRotationGesture(state, pointAtBearing(12));
    expect(result.rotationDeg).toBeCloseTo(12, 9);
  });

  it("never destroys the accumulated angle when Shift is toggled", () => {
    let state = beginRotationGesture(frame(0), pointAtBearing(0));
    state = updateRotationGesture(state, pointAtBearing(44), {
      snapDegrees: 15,
    }).state;
    state = updateRotationGesture(state, pointAtBearing(46), {
      snapDegrees: 15,
    }).state;
    expect(rotationGestureAngle(state)).toBeCloseTo(46, 9);
    expect(rotationGestureAngle(state, { snapDegrees: 15 })).toBeCloseTo(45, 9);
  });

  it("ignores samples inside the pivot dead zone", () => {
    const start = beginRotationGesture(frame(30), {
      x: CENTER.x + 1,
      y: CENTER.y,
    });
    expect(start.anchorBearingDeg).toBeNull();
    // First real sample only anchors the gesture; it must not jump.
    const anchored = updateRotationGesture(start, pointAtBearing(45));
    expect(anchored.rotationDeg).toBeCloseTo(30, 9);
    expect(anchored.state.anchorBearingDeg).toBeCloseTo(45, 9);
  });

  it("keeps the accumulated angle when the pointer crosses the pivot", () => {
    let state = beginRotationGesture(frame(0), pointAtBearing(0));
    state = updateRotationGesture(state, pointAtBearing(90)).state;
    state = updateRotationGesture(state, {
      x: CENTER.x + 1,
      y: CENTER.y,
    }).state;
    const result = updateRotationGesture(state, pointAtBearing(180));
    expect(result.rotationDeg).toBeCloseTo(180, 9);
  });

  it("returns the previous angle for non-finite input", () => {
    const state = beginRotationGesture(frame(12), pointAtBearing(0));
    const result = updateRotationGesture(state, { x: NaN, y: 0 });
    expect(result.rotationDeg).toBeCloseTo(12, 9);
    expect(result.state).toBe(state);
  });

  it("normalizes the reported angle into [0, 360)", () => {
    const state = beginRotationGesture(frame(350), pointAtBearing(0));
    const result = updateRotationGesture(state, pointAtBearing(30));
    expect(result.rotationDeg).toBeCloseTo(20, 9);
    expect(result.rotationDeg).toBeGreaterThanOrEqual(0);
    expect(result.rotationDeg).toBeLessThan(360);
  });
});
