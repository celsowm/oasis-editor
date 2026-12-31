import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditorDocument, createEditorParagraph, createEditorStateFromDocument } from "@/core/editorState.js";
import type { EditorTextBoxData } from "@/core/model.js";
import { paintTextBox } from "@/ui/canvas/canvasTextBoxPainter.js";
import type { CanvasBlockPainters } from "@/ui/canvas/canvasBlockPainters.js";

class StubPath2D {
  moveTo(): void {}
  lineTo(): void {}
  closePath(): void {}
}

afterEach(() => vi.unstubAllGlobals());

function recordingContext() {
  const calls: Array<[string, ...unknown[]]> = [];
  const record = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args]);
  };
  const ctx = {
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    fill: record("fill"),
    stroke: record("stroke"),
    beginPath: record("beginPath"),
    rect: record("rect"),
    clip: record("clip"),
    setLineDash: record("setLineDash"),
    set fillStyle(value: string) { calls.push(["fillStyle", value]); },
    set strokeStyle(value: string) { calls.push(["strokeStyle", value]); },
    set lineWidth(value: number) { calls.push(["lineWidth", value]); },
    set lineCap(value: string) { calls.push(["lineCap", value]); },
    set lineJoin(value: string) { calls.push(["lineJoin", value]); },
    set miterLimit(value: number) { calls.push(["miterLimit", value]); },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe("canvas shape group", () => {
  it("paints nested child shapes through the group transform", () => {
    vi.stubGlobal("Path2D", StubPath2D);
    const state = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("body")]),
    );
    const child = (fill: string, text = ""): EditorTextBoxData => ({
      width: 50,
      height: 25,
      blocks: text ? [createEditorParagraph(text)] : [],
      shape: { preset: "rect", fill },
    });
    const group: EditorTextBoxData = {
      width: 200,
      height: 100,
      blocks: [],
      rotation: 0,
      group: {
        childOffsetX: 0,
        childOffsetY: 0,
        childExtentX: 100,
        childExtentY: 100,
        flipH: true,
        children: [
          { offsetX: 0, offsetY: 0, data: child("#FF0000") },
          {
            offsetX: 50,
            offsetY: 50,
            data: {
              width: 50,
              height: 50,
              blocks: [],
              group: {
                childOffsetX: 0,
                childOffsetY: 0,
                childExtentX: 50,
                childExtentY: 50,
                children: [{ offsetX: 0, offsetY: 0, data: child("#00AA00") }],
              },
            },
          },
        ],
      },
    };
    const { ctx, calls } = recordingContext();
    paintTextBox(
      ctx,
      group,
      state,
      10,
      20,
      200,
      100,
      0,
      () => {},
      {} as CanvasBlockPainters,
    );
    expect(calls).toContainEqual(["scale", -1, 1]);
    expect(calls).toContainEqual(["fillStyle", "#FF0000"]);
    expect(calls).toContainEqual(["fillStyle", "#00AA00"]);
  });
});
