import { describe, expect, it } from "vitest";
import {
  RESIZE_HANDLE_DIRECTIONS,
  handlePagePoint,
  handleSignVector,
  rotateVec,
  toRadians,
  type ObjectFrame,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";
import {
  cursorForHandle,
  resizeFrame,
  type ResizeCursor,
} from "@/core/geometry/objectResize.js";

const frame = (overrides: Partial<ObjectFrame> = {}): ObjectFrame => ({
  center: { x: 100, y: 50 },
  width: 200,
  height: 100,
  rotationDeg: 0,
  ...overrides,
});

const ANGLES = [0, 15, 22.5, 45, 89, 90, 135, 180, 270, 359.9];

const OPPOSITE: Record<ResizeHandleDirection, ResizeHandleDirection> = {
  nw: "se",
  n: "s",
  ne: "sw",
  e: "w",
  se: "nw",
  s: "n",
  sw: "ne",
  w: "e",
};

function outwardDelta(
  direction: ResizeHandleDirection,
  rotationDeg: number,
  distance: number,
): { x: number; y: number } {
  const sign = handleSignVector(direction);
  return rotateVec(
    { x: sign.x * distance, y: sign.y * distance },
    toRadians(rotationDeg),
  );
}

describe("resizeFrame opposite-feature invariant", () => {
  it("keeps the opposite handle or edge fixed at every angle", () => {
    for (const rotationDeg of ANGLES) {
      for (const direction of RESIZE_HANDLE_DIRECTIONS) {
        const original = frame({ rotationDeg });
        const next = resizeFrame(original, {
          handle: direction,
          deltaPage: outwardDelta(direction, rotationDeg, 40),
        });

        const before = handlePagePoint(original, OPPOSITE[direction]);
        const after = handlePagePoint(next, OPPOSITE[direction]);
        expect(after.x).toBeCloseTo(before.x, 6);
        expect(after.y).toBeCloseTo(before.y, 6);
      }
    }
  });

  it("grows only the active axes on unrotated frames", () => {
    const east = resizeFrame(frame(), {
      handle: "e",
      deltaPage: { x: 40, y: 0 },
    });
    expect(east.width).toBeCloseTo(240, 9);
    expect(east.height).toBeCloseTo(100, 9);
    expect(east.center).toEqual({ x: 120, y: 50 });

    const corner = resizeFrame(frame(), {
      handle: "se",
      deltaPage: { x: 40, y: 20 },
    });
    expect(corner.width).toBeCloseTo(240, 9);
    expect(corner.height).toBeCloseTo(120, 9);
    expect(corner.center).toEqual({ x: 120, y: 60 });
  });

  it("projects page-space deltas into the rotated local axes", () => {
    const original = frame({ rotationDeg: 45 });
    const next = resizeFrame(original, {
      handle: "e",
      deltaPage: { x: 10, y: 10 },
    });
    // local delta = (10·√2, 0) ≈ (14.142, 0) → width 214.142, height 100.
    expect(next.width).toBeCloseTo(200 + 10 * Math.SQRT2, 9);
    expect(next.height).toBeCloseTo(100, 9);
    expect(next.center.x).toBeCloseTo(105, 9);
    expect(next.center.y).toBeCloseTo(55, 9);
  });

  it("ignores a drag perpendicular to the active local axis", () => {
    const next = resizeFrame(frame({ rotationDeg: 90 }), {
      handle: "e",
      deltaPage: { x: 10, y: 0 },
    });
    expect(next.width).toBeCloseTo(200, 9);
    expect(next.height).toBeCloseTo(100, 9);
    expect(next.center).toEqual({ x: 100, y: 50 });
  });
});

describe("resizeFrame aspect lock", () => {
  it("projects corner drags onto the aspect diagonal", () => {
    const next = resizeFrame(frame(), {
      handle: "se",
      deltaPage: { x: 50, y: 0 },
      preserveAspectRatio: true,
    });
    // s = (250·200 + 100·100) / (200² + 100²) = 1.2.
    expect(next.width).toBeCloseTo(240, 9);
    expect(next.height).toBeCloseTo(120, 9);
    expect(next.width / next.height).toBeCloseTo(2, 9);
  });

  it("projects a vertical corner drag onto the diagonal", () => {
    const next = resizeFrame(frame(), {
      handle: "se",
      deltaPage: { x: 0, y: 20 },
      preserveAspectRatio: true,
    });
    expect(next.width).toBeCloseTo(208, 9);
    expect(next.height).toBeCloseTo(104, 9);
  });

  it("couples the inactive axis symmetrically on edge handles", () => {
    const next = resizeFrame(frame(), {
      handle: "e",
      deltaPage: { x: 40, y: 0 },
      preserveAspectRatio: true,
    });
    expect(next.width).toBeCloseTo(240, 9);
    expect(next.height).toBeCloseTo(120, 9);
    // Vertical center is unchanged: the coupled height grows both ways.
    expect(next.center.y).toBeCloseTo(50, 9);
    const west = handlePagePoint(next, "w");
    expect(west.x).toBeCloseTo(0, 9);
    expect(west.y).toBeCloseTo(50, 9);
  });

  it("respects minimum bounds without flipping", () => {
    const next = resizeFrame(frame(), {
      handle: "se",
      deltaPage: { x: -1000, y: -1000 },
      preserveAspectRatio: true,
      minWidth: 24,
      minHeight: 24,
    });
    expect(next.width).toBeGreaterThanOrEqual(24);
    expect(next.height).toBeGreaterThanOrEqual(24);
    expect(next.width / next.height).toBeCloseTo(2, 9);
  });

  it("respects maximum bounds while keeping the ratio", () => {
    const next = resizeFrame(frame(), {
      handle: "se",
      deltaPage: { x: 1000, y: 1000 },
      preserveAspectRatio: true,
      maxWidth: 300,
      maxHeight: 150,
    });
    expect(next.width).toBeCloseTo(300, 9);
    expect(next.height).toBeCloseTo(150, 9);
  });
});

describe("resizeFrame bounds and precision", () => {
  it("clamps the dragged dimension to the minimum", () => {
    const next = resizeFrame(frame(), {
      handle: "w",
      deltaPage: { x: 1000, y: 0 },
      minWidth: 24,
    });
    expect(next.width).toBeCloseTo(24, 9);
    expect(next.height).toBeCloseTo(100, 9);
    const east = handlePagePoint(next, "e");
    expect(east.x).toBeCloseTo(200, 9);
  });

  it("does not clamp the inactive dimension", () => {
    const next = resizeFrame(frame({ height: 10 }), {
      handle: "e",
      deltaPage: { x: 10, y: 0 },
      minHeight: 24,
    });
    expect(next.height).toBeCloseTo(10, 9);
  });

  it("keeps the minimum when max < min", () => {
    const next = resizeFrame(frame(), {
      handle: "e",
      deltaPage: { x: 1000, y: 0 },
      minWidth: 50,
      maxWidth: 30,
    });
    expect(next.width).toBeCloseTo(50, 9);
  });

  it("never accumulates rounding across 100 updates", () => {
    const original = frame();
    for (let step = 1; step <= 100; step += 1) {
      const next = resizeFrame(original, {
        handle: "e",
        deltaPage: { x: step * 0.1, y: 0 },
      });
      expect(next.width).toBeCloseTo(200 + step * 0.1, 9);
    }
  });

  it("produces finite output for hostile deltas and preserves rotation", () => {
    for (const deltaPage of [
      { x: Number.NaN, y: Number.NaN },
      { x: Number.POSITIVE_INFINITY, y: Number.NEGATIVE_INFINITY },
      { x: 1e9, y: -1e9 },
    ]) {
      const next = resizeFrame(frame({ rotationDeg: 37 }), {
        handle: "nw",
        deltaPage,
      });
      expect(Number.isFinite(next.center.x)).toBe(true);
      expect(Number.isFinite(next.center.y)).toBe(true);
      expect(Number.isFinite(next.width)).toBe(true);
      expect(Number.isFinite(next.height)).toBe(true);
      expect(next.width).toBeGreaterThanOrEqual(1);
      expect(next.height).toBeGreaterThanOrEqual(1);
      expect(next.rotationDeg).toBe(37);
    }
  });
});

describe("cursorForHandle", () => {
  const expectedAtZero: Record<ResizeHandleDirection, ResizeCursor> = {
    nw: "nwse-resize",
    n: "ns-resize",
    ne: "nesw-resize",
    e: "ew-resize",
    se: "nwse-resize",
    s: "ns-resize",
    sw: "nesw-resize",
    w: "ew-resize",
  };

  it("maps the compass directions at zero rotation", () => {
    for (const direction of RESIZE_HANDLE_DIRECTIONS) {
      expect(cursorForHandle(frame(), direction)).toBe(
        expectedAtZero[direction],
      );
    }
  });

  it("rotates the cursor with the frame", () => {
    const at45 = frame({ rotationDeg: 45 });
    expect(cursorForHandle(at45, "e")).toBe("nwse-resize");
    expect(cursorForHandle(at45, "n")).toBe("nesw-resize");
    expect(cursorForHandle(at45, "nw")).toBe("ns-resize");
    expect(cursorForHandle(at45, "ne")).toBe("ew-resize");

    const at90 = frame({ rotationDeg: 90 });
    expect(cursorForHandle(at90, "e")).toBe("ns-resize");
    expect(cursorForHandle(at90, "s")).toBe("ew-resize");
    expect(cursorForHandle(at90, "nw")).toBe("nesw-resize");
    expect(cursorForHandle(at90, "ne")).toBe("nwse-resize");
  });

  it("always returns one of the four CSS resize classes", () => {
    const allowed = new Set<ResizeCursor>([
      "ew-resize",
      "ns-resize",
      "nwse-resize",
      "nesw-resize",
    ]);
    for (const rotationDeg of ANGLES) {
      for (const direction of RESIZE_HANDLE_DIRECTIONS) {
        expect(allowed.has(cursorForHandle(frame({ rotationDeg }), direction))).toBe(
          true,
        );
      }
    }
  });
});
