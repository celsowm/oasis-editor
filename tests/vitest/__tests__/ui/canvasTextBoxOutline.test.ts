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
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

class StubPath2D {
  moveTo(): void {}
  lineTo(): void {}
  bezierCurveTo(): void {}
  closePath(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function paintShape(textBox: EditorTextBoxData): Call[] {
  vi.stubGlobal("Path2D", StubPath2D);
  const { ctx, calls } = createRecordingContext();
  drawTextBoxShape(ctx, textBox, 10, 20, 100, 50);
  return calls;
}

function shapeBox(
  shape: NonNullable<EditorTextBoxData["shape"]>,
): EditorTextBoxData {
  return { width: 100, height: 50, blocks: [], shape };
}

describe("canvas text box shape outline", () => {
  it("applies cap, join, miter limit and custom dash styling", () => {
    const calls = paintShape(
      shapeBox({
        preset: "rect",
        fill: "#FFFFFF",
        borderColor: "#112233",
        borderWidthPt: 2,
        borderCap: "square",
        borderJoin: "miter",
        borderMiterLimit: 4,
        borderDash: "dash",
        borderCustomDash: [{ dash: 3, space: 1 }],
      }),
    );
    expect(calls).toContainEqual(["strokeStyle", "#112233"]);
    expect(calls).toContainEqual(["lineCap", "square"]);
    expect(calls).toContainEqual(["lineJoin", "miter"]);
    expect(calls).toContainEqual(["miterLimit", 4]);
    // 3x and 1x of the 2pt line width, converted to canvas pixels.
    expect(calls).toContainEqual([
      "setLineDash",
      [6 * PX_PER_POINT, 2 * PX_PER_POINT],
    ]);
    expect(calls.some((call) => call[0] === "stroke")).toBe(true);
  });

  it("keeps a solid border when no dash or custom dash is set", () => {
    const calls = paintShape(
      shapeBox({
        preset: "rect",
        borderColor: "#000000",
        borderWidthPt: 1,
      }),
    );
    expect(calls).toContainEqual(["setLineDash", []]);
    expect(calls.some((call) => call[0] === "lineCap")).toBe(false);
  });
});
