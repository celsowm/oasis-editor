import { describe, expect, it } from "vitest";
import {
  addVec,
  dotVec,
  frameBounds,
  frameLocalCorners,
  frameQuad,
  handlePagePoint,
  localToPage,
  normalizeAngleDelta,
  normalizeDegrees,
  pageToLocal,
  quadBounds,
  rotationKnobPagePoint,
  sameFrame,
  scaleVec,
  subVec,
  vec2,
  type ObjectFrame,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";

const frame = (overrides: Partial<ObjectFrame> = {}): ObjectFrame => ({
  center: { x: 100, y: 50 },
  width: 200,
  height: 100,
  rotationDeg: 0,
  ...overrides,
});

const ANGLES = [0, 15, 22.5, 45, 89, 90, 135, 180, 270, 359.9];

describe("vector helpers", () => {
  it("composes affine operations", () => {
    const a = vec2(3, 4);
    const b = vec2(-1, 2);
    expect(addVec(a, b)).toEqual({ x: 2, y: 6 });
    expect(subVec(a, b)).toEqual({ x: 4, y: 2 });
    expect(scaleVec(a, 2)).toEqual({ x: 6, y: 8 });
    expect(dotVec(a, b)).toBe(5);
  });
});

describe("angle normalization", () => {
  it("normalizes degrees into [0, 360)", () => {
    expect(normalizeDegrees(0)).toBe(0);
    expect(normalizeDegrees(-90)).toBe(270);
    expect(normalizeDegrees(360)).toBe(0);
    expect(normalizeDegrees(725)).toBe(5);
    expect(normalizeDegrees(Number.NaN)).toBe(0);
    expect(normalizeDegrees(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("collapses deltas to the shortest signed rotation", () => {
    expect(normalizeAngleDelta(10)).toBe(10);
    expect(normalizeAngleDelta(350)).toBe(-10);
    expect(normalizeAngleDelta(-350)).toBe(10);
    expect(normalizeAngleDelta(180)).toBe(180);
    expect(normalizeAngleDelta(-180)).toBe(180);
    expect(normalizeAngleDelta(360)).toBe(0);
  });
});

describe("frame mapping", () => {
  it("maps centered local points to page space and back", () => {
    const target = frame();
    expect(localToPage(target, { x: 0, y: 0 })).toEqual({ x: 100, y: 50 });
    expect(localToPage(target, { x: 100, y: 50 })).toEqual({ x: 200, y: 100 });
    expect(pageToLocal(target, { x: 200, y: 100 })).toEqual({ x: 100, y: 50 });
  });

  it("round-trips points at every tested angle, including non-square frames", () => {
    for (const rotationDeg of ANGLES) {
      const target = frame({ rotationDeg });
      for (const point of [
        { x: 0, y: 0 },
        { x: 100, y: 50 },
        { x: -100, y: -50 },
        { x: 73.25, y: -12.5 },
      ]) {
        const back = pageToLocal(target, localToPage(target, point));
        expect(back.x).toBeCloseTo(point.x, 9);
        expect(back.y).toBeCloseTo(point.y, 9);
      }
    }
  });

  it("derives corners in TL, TR, BR, BL order", () => {
    const quad = frameQuad(frame());
    expect(quad).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 },
    ]);
    expect(frameLocalCorners(frame())).toEqual([
      { x: -100, y: -50 },
      { x: 100, y: -50 },
      { x: 100, y: 50 },
      { x: -100, y: 50 },
    ]);
  });

  it("rotates corners clockwise in a Y-down system", () => {
    const quad = frameQuad(frame({ rotationDeg: 90 }));
    expect(quad[0]!.x).toBeCloseTo(150, 9);
    expect(quad[0]!.y).toBeCloseTo(-50, 9);
    expect(quad[1]!.x).toBeCloseTo(150, 9);
    expect(quad[1]!.y).toBeCloseTo(150, 9);
  });

  it("computes the rotated axis-aligned envelope", () => {
    expect(frameBounds(frame())).toEqual({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
    });

    const rotated = frameBounds(frame({ rotationDeg: 90 }));
    expect(rotated.left).toBeCloseTo(50, 9);
    expect(rotated.top).toBeCloseTo(-50, 9);
    expect(rotated.width).toBeCloseTo(100, 9);
    expect(rotated.height).toBeCloseTo(200, 9);

    const diagonal = (200 + 100) * Math.SQRT1_2;
    const at45 = frameBounds(frame({ rotationDeg: 45 }));
    expect(at45.width).toBeCloseTo(diagonal, 9);
    expect(at45.height).toBeCloseTo(diagonal, 9);
  });

  it("maps all eight handles, including under rotation", () => {
    const expectedAtZero: Record<ResizeHandleDirection, [number, number]> = {
      nw: [0, 0],
      n: [100, 0],
      ne: [200, 0],
      e: [200, 50],
      se: [200, 100],
      s: [100, 100],
      sw: [0, 100],
      w: [0, 50],
    };
    for (const [direction, [x, y]] of Object.entries(expectedAtZero)) {
      const point = handlePagePoint(frame(), direction as ResizeHandleDirection);
      expect(point.x).toBeCloseTo(x, 9);
      expect(point.y).toBeCloseTo(y, 9);
    }

    const eastAt90 = handlePagePoint(frame({ rotationDeg: 90 }), "e");
    expect(eastAt90.x).toBeCloseTo(100, 9);
    expect(eastAt90.y).toBeCloseTo(150, 9);
  });

  it("places the rotation knob beyond local north at any angle", () => {
    const knob = rotationKnobPagePoint(frame(), 20);
    expect(knob.x).toBeCloseTo(100, 9);
    expect(knob.y).toBeCloseTo(-20, 9);

    const rotated = rotationKnobPagePoint(frame({ rotationDeg: 90 }), 20);
    expect(rotated.x).toBeCloseTo(170, 9);
    expect(rotated.y).toBeCloseTo(50, 9);
  });

  it("ignores flips for the frame quad", () => {
    const plain = frame();
    const flipped = frame({ flipX: true, flipY: true });
    expect(frameQuad(flipped)).toEqual(frameQuad(plain));
  });
});

describe("quadBounds", () => {
  it("returns the envelope of an explicit quad", () => {
    const bounds = quadBounds([
      { x: 10, y: 20 },
      { x: 30, y: 5 },
      { x: 25, y: 40 },
      { x: 5, y: 35 },
    ]);
    expect(bounds).toEqual({ left: 5, top: 5, width: 25, height: 35 });
  });
});

describe("sameFrame", () => {
  it("compares placement within tolerance, normalizing rotation", () => {
    expect(sameFrame(frame(), frame({ rotationDeg: 360 }))).toBe(true);
    expect(
      sameFrame(frame(), frame({ rotationDeg: 0.0000001 }), 1e-6),
    ).toBe(true);
    expect(sameFrame(frame(), frame({ rotationDeg: 0.0000001 }))).toBe(false);
    expect(sameFrame(frame(), frame({ rotationDeg: 0.001 }))).toBe(false);
    expect(sameFrame(frame(), frame({ width: 200.5 }))).toBe(false);
    expect(sameFrame(frame(), frame({ center: { x: 100, y: 50.5 } }))).toBe(
      false,
    );
    expect(sameFrame(frame(), frame({ flipX: true }))).toBe(false);
    expect(sameFrame(frame({ flipX: true }), frame({ flipX: true }))).toBe(true);
  });
});
