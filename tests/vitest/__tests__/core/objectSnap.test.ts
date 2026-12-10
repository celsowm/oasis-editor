import { describe, expect, it } from "vitest";
import {
  buildSnapContext,
  rotatedSnapRect,
  snapRect,
  snapResizeDelta,
} from "@/core/geometry/objectSnap.js";

const targets = {
  vertical: [80, 400, 720],
  horizontal: [80, 500, 920],
};

function rect(left: number, top: number, width = 100, height = 50) {
  return { left, top, width, height };
}

describe("floating rectangle snapping", () => {
  it("snaps the left edge to the nearest vertical guide", () => {
    const result = snapRect(rect(84, 300), targets, 6);
    expect(result.deltaX).toBe(-4);
    expect(result.guideX).toBe(80);
    expect(result.deltaY).toBe(0);
    expect(result.guideY).toBeUndefined();
  });

  it("snaps the right edge and center independently", () => {
    const right = snapRect(rect(615, 300), targets, 6);
    expect(right.deltaX).toBe(5);
    expect(right.guideX).toBe(720);

    const center = snapRect(rect(346, 300), targets, 6);
    expect(center.deltaX).toBe(4);
    expect(center.guideX).toBe(400);
  });

  it("snaps both axes in one sample", () => {
    const result = snapRect(rect(84, 84), targets, 6);
    expect(result.deltaX).toBe(-4);
    expect(result.deltaY).toBe(-4);
    expect(result.guideX).toBe(80);
    expect(result.guideY).toBe(80);
  });

  it("does not snap outside the threshold", () => {
    const result = snapRect(rect(90, 90), targets, 6);
    expect(result).toEqual({ deltaX: 0, deltaY: 0 });
  });

  it("picks the nearest of competing guides", () => {
    const result = snapRect(rect(403, 300), targets, 6);
    expect(result.deltaX).toBe(-3);
    expect(result.guideX).toBe(400);
  });

  it("prefers the first equal-distance candidate deterministically", () => {
    const result = snapRect(rect(3, 0), { vertical: [0, 6], horizontal: [] }, 4);
    expect(result.guideX).toBe(0);
    expect(result.deltaX).toBe(-3);
  });

  it("is disabled for zero, negative or non-finite thresholds", () => {
    expect(snapRect(rect(81, 300), targets, 0).deltaX).toBe(0);
    expect(snapRect(rect(81, 300), targets, -2).deltaX).toBe(0);
    expect(snapRect(rect(81, 300), targets, Number.NaN).deltaX).toBe(0);
  });

  it("ignores non-finite rectangles", () => {
    expect(snapRect(rect(Number.NaN, 300), targets, 6).deltaX).toBe(0);
  });

  it("uses rotated bounds for the moving rect", () => {
    const bounds = rotatedSnapRect(rect(100, 100, 200, 100), 90);
    expect(bounds.left).toBeCloseTo(150, 9);
    expect(bounds.top).toBeCloseTo(50, 9);
    expect(bounds.width).toBeCloseTo(100, 9);
    expect(bounds.height).toBeCloseTo(200, 9);
  });

  it("leaves unrotated rects unchanged", () => {
    const input = rect(20, 30);
    expect(rotatedSnapRect(input, 0)).toBe(input);
    expect(rotatedSnapRect(input, 360)).toBe(input);
    expect(rotatedSnapRect(input, Number.NaN)).toBe(input);
  });

  it("builds page and rotated-object candidates", () => {
    const context = buildSnapContext(
      {
        left: 0,
        top: 0,
        width: 800,
        height: 1000,
        bodyTop: 80,
        bodyBottom: 900,
      },
      { rect: rect(100, 100, 200, 100), rotationDeg: 90 },
      [{ rect: rect(400, 300, 100, 50), rotationDeg: 90 }],
    );
    // Moving object's rotated AABB: swapped extents around the same center.
    expect(context.rect).toEqual({ left: 150, top: 50, width: 100, height: 200 });
    expect(context.targets.vertical).toContain(400); // page left
    expect(context.targets.vertical).toContain(800); // page right
    // Other object rotated to 50×100 at x 425, y 275; its center is 450.
    expect(context.targets.vertical).toContain(450);
    expect(context.targets.horizontal).toContain(325);
    expect(context.page).toEqual({ left: 0, top: 0, width: 800, height: 1000 });
  });

  it("adds margin, column and other-object candidates", () => {
    const context = buildSnapContext(
      {
        left: 0,
        top: 0,
        width: 800,
        height: 1000,
        bodyTop: 80,
        bodyBottom: 900,
        contentLeft: 100,
        contentRight: 700,
        columnEdges: [100, 390, 410, 700],
      },
      { rect: rect(200, 200, 100, 50) },
      [{ rect: rect(500, 300, 100, 50) }],
    );
    expect(context.targets.vertical).toEqual(
      expect.arrayContaining([0, 400, 800, 100, 390, 410, 700, 500, 550, 600]),
    );
    // The text area center is a candidate as well.
    expect(context.targets.vertical).toContain(400);
  });

  it("never accumulates: the same input always returns the same correction", () => {
    const first = snapRect(rect(84, 300), targets, 6);
    const second = snapRect(rect(84, 300), targets, 6);
    expect(second).toEqual(first);
  });
});

describe("resize handle snapping", () => {
  const frame = {
    center: { x: 400, y: 500 },
    width: 200,
    height: 100,
    rotationDeg: 0,
  };

  it("snaps the east handle to a vertical guide", () => {
    // East edge starts at 500; dragging +116 lands at 616, near guide 620.
    const result = snapResizeDelta(frame, "e", { x: 116, y: 0 }, {
      vertical: [620],
      horizontal: [],
    }, 6);
    expect(result.x).toBe(120);
    expect(result.guideX).toBe(620);
    expect(result.y).toBe(0);
  });

  it("snaps the south handle to a horizontal guide", () => {
    // South edge starts at 550; +46 lands at 596, near 600.
    const result = snapResizeDelta(frame, "s", { x: 0, y: 46 }, {
      vertical: [],
      horizontal: [600],
    }, 6);
    expect(result.y).toBe(50);
    expect(result.guideY).toBe(600);
  });

  it("snaps a corner handle on both axes", () => {
    const result = snapResizeDelta(frame, "se", { x: 117, y: 48 }, {
      vertical: [620],
      horizontal: [600],
    }, 6);
    expect(result.x).toBe(120);
    expect(result.y).toBe(50);
    expect(result.guideX).toBe(620);
    expect(result.guideY).toBe(600);
  });

  it("leaves the delta unchanged beyond the threshold", () => {
    const target = { vertical: [700], horizontal: [] };
    expect(snapResizeDelta(frame, "e", { x: 120, y: 0 }, target, 6)).toEqual({
      x: 120,
      y: 0,
    });
  });

  it("does not snap a rotated frame", () => {
    const rotated = { ...frame, rotationDeg: 45 };
    expect(
      snapResizeDelta(rotated, "e", { x: 117, y: 0 }, {
        vertical: [620],
        horizontal: [],
      }, 6),
    ).toEqual({ x: 117, y: 0 });
  });

  it("disables snapping for non-positive thresholds", () => {
    const target = { vertical: [620], horizontal: [] };
    expect(snapResizeDelta(frame, "e", { x: 117, y: 0 }, target, 0)).toEqual({
      x: 117,
      y: 0,
    });
  });

  it("matches the delta from the handle anchor, not the frame center", () => {
    // The north handle starts at y=450; a +46 drag lands at 496, near 500.
    const result = snapResizeDelta(frame, "n", { x: 0, y: 46 }, {
      vertical: [],
      horizontal: [500],
    }, 6);
    expect(result.y).toBe(50);
    expect(result.guideY).toBe(500);
  });
});
