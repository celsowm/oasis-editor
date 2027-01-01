import { describe, expect, it, vi } from "vitest";
import { drawMathExpression, measureMathExpression } from "@/ui/math/mathPainter.js";

function canvasStub() {
  return {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 10 })),
  };
}

describe("Canvas math painting", () => {
  it("uses the shared layout for fraction rules and glyphs", () => {
    const expression = {
      version: 1 as const,
      children: [
        {
          kind: "fraction" as const,
          numerator: [{ kind: "text" as const, value: "a" }],
          denominator: [{ kind: "text" as const, value: "b" }],
        },
      ],
    };
    const ctx = canvasStub();
    drawMathExpression(
      ctx as unknown as CanvasRenderingContext2D,
      expression,
      100,
      200,
      20,
      "#123456",
    );

    expect(ctx.fillText.mock.calls.map((call) => call[0])).toEqual(["a", "b"]);
    expect(ctx.stroke).toHaveBeenCalledOnce();
    expect(ctx.moveTo).toHaveBeenCalledOnce();
    expect(ctx.lineTo).toHaveBeenCalledOnce();
    expect(ctx.moveTo.mock.calls[0]![1]).toBeLessThan(200);
    expect((ctx as unknown as { fillStyle: string }).fillStyle).toBe("#123456");
    expect(measureMathExpression(expression, 20).width).toBeGreaterThan(0);
  });

  it("keeps manual continuation baselines inside the measured paragraph line", () => {
    const ctx = canvasStub();
    const expression = {
      version: 1 as const,
      display: true,
      children: [
        { kind: "text" as const, value: "a=b" },
        { kind: "text" as const, value: "+c", style: { breakBefore: true, alignAt: 1 } },
      ],
    };
    const { height } = measureMathExpression(expression, 20);
    drawMathExpression(
      ctx as unknown as CanvasRenderingContext2D,
      expression,
      100,
      200 + height * 0.8,
      20,
      "#000",
      { lineHeight: height },
    );
    const calls = ctx.fillText.mock.calls;
    expect(calls[1]).toEqual(["=", 111, 216]);
    expect(calls[3]).toEqual(["+", 111, 241]);
    expect(calls[4]![2]).toBeLessThan(200 + height);
  });

  it("paints scripts without falling back to linear text", () => {
    const ctx = canvasStub();
    drawMathExpression(
      ctx as unknown as CanvasRenderingContext2D,
      {
        version: 1,
        children: [
          {
            kind: "script",
            base: [{ kind: "text", value: "x" }],
            superscript: [{ kind: "text", value: "2" }],
          },
        ],
      },
      0,
      100,
      20,
      "#000",
    );
    expect(ctx.fillText.mock.calls.map((call) => call[0])).toEqual(["x", "2"]);
    expect(ctx.stroke).not.toHaveBeenCalled();
  });
});
