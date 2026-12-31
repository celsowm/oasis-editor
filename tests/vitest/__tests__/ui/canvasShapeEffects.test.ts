import { afterEach, describe, expect, it, vi } from "vitest";
import { drawTextBoxShape } from "@/ui/canvas/canvasTextBoxPainter.js";
import { PX_PER_POINT } from "@/core/units.js";
import type { EditorTextBoxData } from "@/core/model.js";

type Call = [string, ...unknown[]];

function createRecordingContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Call[];
} {
  const calls: Call[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args]);
    };
  const ctx = {
    save: record("save"),
    restore: record("restore"),
    fill: record("fill"),
    stroke: record("stroke"),
    setLineDash: record("setLineDash"),
    set fillStyle(value: string) {
      calls.push(["fillStyle", value]);
    },
    set strokeStyle(value: string) {
      calls.push(["strokeStyle", value]);
    },
    set lineWidth(value: number) {
      calls.push(["lineWidth", value]);
    },
    set lineCap(value: string) {
      calls.push(["lineCap", value]);
    },
    set lineJoin(value: string) {
      calls.push(["lineJoin", value]);
    },
    set miterLimit(value: number) {
      calls.push(["miterLimit", value]);
    },
    set shadowColor(value: string) {
      calls.push(["shadowColor", value]);
    },
    set shadowBlur(value: number) {
      calls.push(["shadowBlur", value]);
    },
    set shadowOffsetX(value: number) {
      calls.push(["shadowOffsetX", value]);
    },
    set shadowOffsetY(value: number) {
      calls.push(["shadowOffsetY", value]);
    },
    set filter(value: string) {
      calls.push(["filter", value]);
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

class StubPath2D {
  moveTo(): void {}
  lineTo(): void {}
  bezierCurveTo(): void {}
  closePath(): void {}
}

afterEach(() => vi.unstubAllGlobals());

function paint(shape: NonNullable<EditorTextBoxData["shape"]>): Call[] {
  vi.stubGlobal("Path2D", StubPath2D);
  const { ctx, calls } = createRecordingContext();
  drawTextBoxShape(ctx, { width: 100, height: 50, blocks: [], shape }, 10, 20, 100, 50);
  return calls;
}

describe("canvas shape effects", () => {
  it("draws an outer shadow pass and soft-edge filter before the fill", () => {
    const calls = paint({
      preset: "rect",
      fill: "#FFFFFF",
      effects: {
        outerShadow: {
          color: "#000000",
          alpha: 0.5,
          blurPt: 2,
          distPt: 3,
          dirDeg: 90,
        },
        softEdge: { radiusPt: 5 },
      },
    });
    expect(calls).toContainEqual(["shadowColor", "rgba(0,0,0,0.5)"]);
    expect(calls).toContainEqual(["shadowBlur", 2 * PX_PER_POINT]);
    expect(calls.some((call) => call[0] === "shadowOffsetX" && Math.abs(call[1] as number) < 1e-6)).toBe(true);
    expect(calls.some((call) => call[0] === "shadowOffsetY" && Math.abs((call[1] as number) - 3 * PX_PER_POINT) < 1e-6)).toBe(true);
    expect(calls.filter((call) => call[0] === "fill")).toHaveLength(2);
    expect(calls.some((call) => call[0] === "filter" && call[1] === `blur(${5 * PX_PER_POINT}px)`)).toBe(true);
  });

  it("draws a glow pass with radius blur", () => {
    const calls = paint({
      preset: "rect",
      fill: "#FFFFFF",
      effects: {
        glow: { color: "#FF0000", alpha: 0.4, radiusPt: 8 },
      },
    });
    expect(calls).toContainEqual(["shadowColor", "rgba(255,0,0,0.4)"]);
    expect(calls).toContainEqual(["shadowBlur", 8 * PX_PER_POINT]);
  });
});
