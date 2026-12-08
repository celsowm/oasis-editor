import { describe, expect, it } from "vitest";
import {
  contourBounds,
  contourPointToPage,
  contourToPage,
} from "@/core/geometry/objectContour.js";
import { frameBounds, type ObjectFrame } from "@/core/geometry/objectTransform.js";

const frame = (overrides: Partial<ObjectFrame> = {}): ObjectFrame => ({
  center: { x: 100, y: 50 },
  width: 200,
  height: 100,
  rotationDeg: 0,
  ...overrides,
});

const UNIT_SQUARE = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

describe("contourPointToPage", () => {
  it("maps fractional points onto the unrotated frame", () => {
    const target = frame();
    expect(contourPointToPage(target, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(contourPointToPage(target, { x: 1, y: 1 })).toEqual({
      x: 200,
      y: 100,
    });
    expect(contourPointToPage(target, { x: 0.5, y: 0.5 })).toEqual({
      x: 100,
      y: 50,
    });
  });

  it("maps points through rotation", () => {
    const point = contourPointToPage(frame({ rotationDeg: 90 }), {
      x: 0,
      y: 0,
    });
    expect(point.x).toBeCloseTo(150, 9);
    expect(point.y).toBeCloseTo(-50, 9);
  });

  it("mirrors content when the frame is flipped", () => {
    const flippedX = contourPointToPage(frame({ flipX: true }), { x: 0, y: 0 });
    expect(flippedX).toEqual({ x: 200, y: 0 });

    const flippedY = contourPointToPage(frame({ flipY: true }), { x: 0, y: 0 });
    expect(flippedY).toEqual({ x: 0, y: 100 });

    const both = contourPointToPage(
      frame({ flipX: true, flipY: true }),
      { x: 0.25, y: 0.25 },
    );
    expect(both.x).toBeCloseTo(150, 9);
    expect(both.y).toBeCloseTo(75, 9);
  });
});

describe("contourToPage", () => {
  it("retains the polygon instead of falling back to a rectangle", () => {
    const triangle = [
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const mapped = contourToPage(frame(), triangle);
    expect(mapped).toHaveLength(3);
    expect(mapped[0]).toEqual({ x: 100, y: 0 });
    expect(mapped[1]).toEqual({ x: 200, y: 100 });
    expect(mapped[2]).toEqual({ x: 0, y: 100 });
  });

  it("maps rotated contours that exceed the axis-aligned frame", () => {
    const target = frame({ rotationDeg: 45 });
    const mapped = contourToPage(target, UNIT_SQUARE);
    const bounds = contourBounds(mapped);
    const frameEnvelope = frameBounds(target);
    // A rotated square contour equals the frame's own rotated envelope here.
    expect(bounds.width).toBeCloseTo(frameEnvelope.width, 9);
    expect(bounds.height).toBeCloseTo(frameEnvelope.height, 9);
  });
});

describe("contourBounds", () => {
  it("returns zero for an empty contour", () => {
    expect(contourBounds([])).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
  });

  it("computes the envelope of arbitrary points", () => {
    expect(
      contourBounds([
        { x: 10, y: 20 },
        { x: 30, y: 5 },
        { x: 25, y: 40 },
      ]),
    ).toEqual({ left: 10, top: 5, width: 20, height: 35 });
  });
});
