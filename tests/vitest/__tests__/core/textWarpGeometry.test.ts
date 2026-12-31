import { describe, expect, it } from "vitest";
import { resolveTextWarpPoint } from "@/core/geometry/textWarpGeometry.js";

const box = { left: 10, top: 20, width: 200, height: 80 };

describe("a:prstTxWarp geometry", () => {
  it("leaves plain/no-shape warps unchanged", () => {
    for (const preset of ["textPlain", "textNoShape"]) {
      expect(
        resolveTextWarpPoint({ preset }, box, 100, 60),
      ).toEqual({ x: 100, y: 60, rotationDeg: 0 });
    }
  });

  it("arches text upward at the centre and rotates the edges", () => {
    const centre = resolveTextWarpPoint({ preset: "textArchUp" }, box, 110, 60);
    const left = resolveTextWarpPoint({ preset: "textArchUp" }, box, 10, 60);
    const right = resolveTextWarpPoint({ preset: "textArchUp" }, box, 210, 60);
    expect(centre.y).toBeLessThan(60);
    expect(left.y).toBeCloseTo(60, 4);
    expect(right.y).toBeCloseTo(60, 4);
    expect(left.rotationDeg).toBeLessThan(0);
    expect(right.rotationDeg).toBeGreaterThan(0);

    const down = resolveTextWarpPoint(
      { preset: "textArchDown" },
      box,
      110,
      60,
    );
    expect(down.y).toBeGreaterThan(60);
  });

  it("waves, slants and cascades glyph positions deterministically", () => {
    const waveA = resolveTextWarpPoint({ preset: "textWave1" }, box, 60, 60);
    const waveB = resolveTextWarpPoint({ preset: "textWave1" }, box, 160, 60);
    expect(waveA.y).not.toBeCloseTo(60, 4);
    expect(waveA.y).toBeCloseTo(-waveB.y + 120, 4);

    const slantUp = resolveTextWarpPoint({ preset: "textSlantUp" }, box, 10, 60);
    const slantDown = resolveTextWarpPoint(
      { preset: "textSlantDown" },
      box,
      10,
      60,
    );
    expect(slantUp.y).toBeGreaterThan(60);
    expect(slantDown.y).toBeLessThan(60);

    const cascade = resolveTextWarpPoint(
      { preset: "textCascadeUp" },
      box,
      110,
      60,
    );
    expect(cascade.y).not.toBeCloseTo(60, 4);
  });

  it("maps fade presets to per-glyph opacity without moving glyphs", () => {
    const left = resolveTextWarpPoint({ preset: "textFadeRight" }, box, 10, 60);
    const right = resolveTextWarpPoint({ preset: "textFadeRight" }, box, 210, 60);
    expect(left).toMatchObject({ x: 10, y: 60, rotationDeg: 0 });
    expect(left.opacity).toBeCloseTo(1, 4);
    expect(right.opacity).toBeCloseTo(0, 4);
    const fadeLeft = resolveTextWarpPoint({ preset: "textFadeLeft" }, box, 210, 60);
    expect(fadeLeft.opacity).toBeCloseTo(1, 4);
    const top = resolveTextWarpPoint({ preset: "textFadeUp" }, box, 100, 20);
    const bottom = resolveTextWarpPoint({ preset: "textFadeUp" }, box, 100, 100);
    expect(top.opacity).toBeCloseTo(0, 4);
    expect(bottom.opacity).toBeCloseTo(1, 4);
    const downTop = resolveTextWarpPoint({ preset: "textFadeDown" }, box, 100, 20);
    expect(downTop.opacity).toBeCloseTo(1, 4);
  });

  it("warps every pour and alternating inflate preset", () => {
    for (const preset of [
      "textCirclePour",
      "textDeflateInflate",
      "textDeflateInflateDeflate",
    ]) {
      const centre = resolveTextWarpPoint({ preset }, box, 110, 40);
      const edge = resolveTextWarpPoint({ preset }, box, 85, 40);
      expect(centre.y !== 40 || edge.y !== 40).toBe(true);
    }
    expect(
      resolveTextWarpPoint({ preset: "textCirclePour" }, box, 85, 40).y,
    ).not.toBeCloseTo(40, 4);
  });

  it("honours the adj1 adjustment within its clamp", () => {
    const base = resolveTextWarpPoint({ preset: "textArchUp" }, box, 110, 60);
    const deeper = resolveTextWarpPoint(
      { preset: "textArchUp", adjustments: { adj1: 100_000_000 } },
      box,
      110,
      60,
    );
    expect(deeper.y).toBeLessThan(base.y);
    const clamped = resolveTextWarpPoint(
      { preset: "textArchUp", adjustments: { adj1: 999_999_999 } },
      box,
      110,
      60,
    );
    expect(clamped.y).toBeCloseTo(deeper.y, 4);
  });
});
