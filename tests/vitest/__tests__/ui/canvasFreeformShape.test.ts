import { afterEach, describe, expect, it, vi } from "vitest";
import { drawTextBoxShape } from "@/ui/canvas/canvasTextBoxPainter.js";
import type { EditorTextBoxData } from "@/core/model.js";

class RecordingPath2D {
  static last: RecordingPath2D | null = null;
  ops: Array<[string, ...number[]]> = [];
  constructor() {
    RecordingPath2D.last = this;
  }
  moveTo(x: number, y: number): void {
    this.ops.push(["move", x, y]);
  }
  lineTo(x: number, y: number): void {
    this.ops.push(["line", x, y]);
  }
  closePath(): void {
    this.ops.push(["close"]);
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("canvas freeform shapes", () => {
  it("builds separate fill and stroke paths for open and closed freeform paths", () => {
    vi.stubGlobal("Path2D", RecordingPath2D);
    const calls: Array<[string, ...unknown[]]> = [];
    const ctx = {
      save: () => calls.push(["save"]),
      restore: () => calls.push(["restore"]),
      fill: () => calls.push(["fill"]),
      stroke: () => calls.push(["stroke"]),
      setLineDash: () => {},
      set fillStyle(_value: string) {},
      set strokeStyle(_value: string) {},
      set lineWidth(_value: number) {},
      set lineCap(_value: string) {},
      set lineJoin(_value: string) {},
      set miterLimit(_value: number) {},
    } as unknown as CanvasRenderingContext2D;
    const textBox: EditorTextBoxData = {
      width: 100,
      height: 50,
      blocks: [],
      shape: {
        fill: "#FFFFFF",
        borderColor: "#000000",
        borderWidthPt: 1,
        freeform: {
          width: 100,
          height: 50,
          paths: [
            {
              points: [
                { x: 0, y: 0 },
                { x: 100, y: 50 },
              ],
              closed: true,
            },
            {
              points: [
                { x: 10, y: 10 },
                { x: 20, y: 20 },
              ],
              closed: false,
              fill: false,
            },
          ],
        },
      },
    };
    drawTextBoxShape(ctx, textBox, 10, 20, 100, 50);
    expect(calls.filter((call) => call[0] === "fill")).toHaveLength(1);
    expect(calls.filter((call) => call[0] === "stroke")).toHaveLength(1);
    // Last created path is the stroke path with both subpaths.
    expect(RecordingPath2D.last?.ops).toContainEqual(["move", 10, 20]);
    expect(RecordingPath2D.last?.ops).toContainEqual(["line", 110, 70]);
    expect(RecordingPath2D.last?.ops).toContainEqual(["move", 20, 30]);
    expect(RecordingPath2D.last?.ops).toContainEqual(["line", 30, 40]);
    expect(RecordingPath2D.last?.ops).toContainEqual(["close"]);
  });
});
