import { describe, expect, it } from "vitest";
import { snapRect } from "@/core/geometry/objectSnap.js";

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

  it("never accumulates: the same input always returns the same correction", () => {
    const first = snapRect(rect(84, 300), targets, 6);
    const second = snapRect(rect(84, 300), targets, 6);
    expect(second).toEqual(first);
  });
});
