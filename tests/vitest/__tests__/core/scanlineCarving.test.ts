import { describe, expect, it } from "vitest";
import {
  coveredIntervalsAtScanline,
  intersectsVertically,
  mergeIntervals,
  polygonCoveredIntervals,
  subtractInterval,
} from "@/core/geometry/scanlineCarving.js";

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
] as const;

describe("scanline polygon carving", () => {
  it("intersects vertical bands with exclusive edges", () => {
    expect(intersectsVertically(0, 10, 5, 15)).toBe(true);
    expect(intersectsVertically(0, 10, 10, 20)).toBe(false);
    expect(intersectsVertically(0, 10, -5, 0)).toBe(false);
  });

  it("finds the polygon span at a single scanline", () => {
    expect(coveredIntervalsAtScanline(square, 5)).toEqual([
      { left: 0, right: 10 },
    ]);
  });

  it("unions samples across the line band conservatively", () => {
    // A diamond spans different x at each y; the union across the band must
    // cover the widest extent, not just the mid scanline.
    const diamond = [
      { x: 10, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 10 },
    ] as const;
    expect(polygonCoveredIntervals(diamond, 0, 20)).toEqual([
      { left: 0, right: 20 },
    ]);
  });

  it("subtracts an interval and splits the remaining segments", () => {
    expect(
      subtractInterval([{ left: 0, right: 100 }], 40, 60),
    ).toEqual([
      { left: 0, right: 40 },
      { left: 60, right: 100 },
    ]);
  });

  it("keeps segments that do not intersect the cut", () => {
    const segments = [
      { left: 0, right: 20 },
      { left: 80, right: 100 },
    ];
    expect(subtractInterval(segments, 40, 60)).toEqual(segments);
    expect(subtractInterval(segments, 81, 100)).toEqual([
      { left: 0, right: 20 },
    ]);
  });

  it("drops slivers below the minimum width", () => {
    expect(
      subtractInterval([{ left: 0, right: 100 }], 39.5, 99.5),
    ).toEqual([{ left: 0, right: 39.5 }]);
  });

  it("merges overlapping and touching intervals", () => {
    expect(
      mergeIntervals([
        { left: 10, right: 20 },
        { left: 0, right: 10 },
        { left: 15, right: 30 },
        { left: 50, right: 60 },
      ]),
    ).toEqual([
      { left: 0, right: 30 },
      { left: 50, right: 60 },
    ]);
  });

  it("degrades malformed polygons and bands to no coverage", () => {
    expect(polygonCoveredIntervals([{ x: 0, y: 0 }], 0, 10)).toEqual([]);
    expect(polygonCoveredIntervals(square, 10, 0)).toEqual([]);
    expect(polygonCoveredIntervals(square, Number.NaN, 10)).toEqual([]);
    expect(coveredIntervalsAtScanline([], 5)).toEqual([]);
  });
});
