import { describe, expect, it } from "vitest";
import {
  proofingWavePath,
  proofingWavePoints,
} from "@/ui/proofing/proofingWavePath.js";

describe("proofingWavePoints", () => {
  it("starts and ends on the center line at the exact edges", () => {
    const points = proofingWavePoints(50);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[points.length - 1]).toEqual({ x: 50, y: 0 });
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(50);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(1);
    }
  });

  it("alternates amplitude every half wavelength", () => {
    const points = proofingWavePoints(12, { amplitude: 1, wavelength: 6 });
    // Half wavelength = 3 → points at x 0,3,6,9,12 plus the final center point.
    expect(points.map((point) => point.y)).toEqual([0, -1, 1, -1, 1, 0]);
    expect(points.map((point) => point.x)).toEqual([0, 3, 6, 9, 12, 12]);
  });

  it("clamps tiny segments to their actual right edge", () => {
    const points = proofingWavePoints(1);
    expect(points[points.length - 1]).toEqual({ x: 1, y: 0 });
    for (const point of points) expect(point.x).toBeLessThanOrEqual(1);
  });

  it("clamps invalid amplitude and wavelength", () => {
    const points = proofingWavePoints(10, { amplitude: 0, wavelength: 0 });
    for (const point of points) {
      expect(Math.abs(point.y)).toBeLessThanOrEqual(0.25);
    }
  });
});

describe("proofingWavePath", () => {
  it("emits an SVG path centered in the viewBox", () => {
    const path = proofingWavePath(6, { amplitude: 1, wavelength: 6 });
    // Center line at amplitude + 0.5 = 1.5; alternating 0.5 / 2.5.
    expect(path).toBe("M0,1.5 L3,0.5 L6,2.5 L6,1.5");
  });

  it("rounds coordinates to two decimals", () => {
    const path = proofingWavePath(1.23456);
    expect(path).toContain("L1.23,");
  });
});
