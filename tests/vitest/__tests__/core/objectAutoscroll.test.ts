import { describe, expect, it } from "vitest";
import {
  computeAutoscrollVelocity,
  DEFAULT_AUTOSCROLL_EDGE_PX,
  DEFAULT_AUTOSCROLL_MAX_STEP_PX,
} from "@/core/geometry/objectAutoscroll.js";

const viewport = { left: 0, top: 0, right: 800, bottom: 600 };

describe("computeAutoscrollVelocity", () => {
  it("does not scroll in the middle of the viewport", () => {
    expect(computeAutoscrollVelocity({ x: 400, y: 300 }, viewport)).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("scrolls up inside the top band", () => {
    // Halfway into the band is half the maximum speed.
    const velocity = computeAutoscrollVelocity(
      { x: 400, y: DEFAULT_AUTOSCROLL_EDGE_PX / 2 },
      viewport,
    );
    expect(velocity.x).toBe(0);
    expect(velocity.y).toBe(-DEFAULT_AUTOSCROLL_MAX_STEP_PX / 2);
  });

  it("scrolls right inside the right band", () => {
    const velocity = computeAutoscrollVelocity(
      { x: 800 - DEFAULT_AUTOSCROLL_EDGE_PX / 2, y: 300 },
      viewport,
    );
    expect(velocity.x).toBe(DEFAULT_AUTOSCROLL_MAX_STEP_PX / 2);
    expect(velocity.y).toBe(0);
  });

  it("scrolls diagonally in a corner", () => {
    const velocity = computeAutoscrollVelocity({ x: 800, y: 600 }, viewport);
    expect(velocity.x).toBe(DEFAULT_AUTOSCROLL_MAX_STEP_PX);
    expect(velocity.y).toBe(DEFAULT_AUTOSCROLL_MAX_STEP_PX);
  });

  it("keeps full speed when the pointer leaves the viewport", () => {
    expect(computeAutoscrollVelocity({ x: -400, y: 900 }, viewport)).toEqual({
      x: -DEFAULT_AUTOSCROLL_MAX_STEP_PX,
      y: DEFAULT_AUTOSCROLL_MAX_STEP_PX,
    });
  });

  it("honors custom edge thickness and maximum step", () => {
    const velocity = computeAutoscrollVelocity(
      { x: 400, y: 10 },
      viewport,
      { edgePx: 20, maxStepPx: 8 },
    );
    // Halfway into a 20 px band, so half of the 8 px maximum.
    expect(velocity.y).toBe(-4);
  });

  it("treats a pointer exactly on the edge as full speed", () => {
    expect(computeAutoscrollVelocity({ x: 0, y: 300 }, viewport).x).toBe(
      -DEFAULT_AUTOSCROLL_MAX_STEP_PX,
    );
  });

  it("degrades invalid input to no scroll", () => {
    expect(
      computeAutoscrollVelocity(
        { x: Number.NaN, y: Number.POSITIVE_INFINITY },
        viewport,
      ),
    ).toEqual({ x: 0, y: 0 });
    expect(
      computeAutoscrollVelocity(
        { x: 400, y: 300 },
        { left: 0, top: 0, right: Number.NaN, bottom: 600 },
      ),
    ).toEqual({ x: 0, y: 0 });
    expect(
      computeAutoscrollVelocity(
        { x: 400, y: 300 },
        { left: 0, top: 0, right: 0, bottom: 0 },
      ),
    ).toEqual({ x: 0, y: 0 });
    expect(
      computeAutoscrollVelocity(
        { x: 0, y: 0 },
        viewport,
        { edgePx: -1, maxStepPx: 0 },
      ),
    ).toEqual({
      x: -DEFAULT_AUTOSCROLL_MAX_STEP_PX,
      y: -DEFAULT_AUTOSCROLL_MAX_STEP_PX,
    });
  });
});
