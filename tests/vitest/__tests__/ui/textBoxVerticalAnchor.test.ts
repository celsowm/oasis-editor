import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  resolveTextBoxVerticalOffset,
} from "@/ui/canvas/textBoxRenderHeight.js";
import { renderTextBoxContent } from "@/ui/canvas/canvasTextBoxPainter.js";
import type { CanvasBlockPainters } from "@/ui/canvas/canvasBlockPainters.js";
import type { EditorTextBoxData } from "@/core/model.js";

function makeTextBox(anchor: string): EditorTextBoxData {
  return {
    width: 200,
    height: 100,
    body: { paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, anchor },
    blocks: [createEditorParagraphFromRuns([{ text: "Anchor" }])],
  };
}

function state() {
  return createEditorStateFromDocument(
    createEditorDocument([createEditorParagraphFromRuns([{ text: "x" }])]),
  );
}

describe("text box bodyPr vertical anchor", () => {
  it("paints only the overflow in a linked frame and redraws after resizing", () => {
    const head: EditorTextBoxData = {
      width: 200,
      height: 32,
      link: { id: 7, sequence: 0 },
      blocks: ["First", "Second"].map((text) =>
        createEditorParagraphFromRuns([{ text }]),
      ),
    };
    const tail: EditorTextBoxData = {
      width: 200,
      height: 100,
      link: { id: 7, sequence: 1 },
      blocks: [],
    };
    const painted: string[] = [];
    const painters = {
      drawParagraph: (_ctx, _paragraph, lines) => {
        for (const line of lines) {
          painted.push(...line.fragments.map((fragment) => fragment.text));
        }
      },
      drawTable: vi.fn(),
    } satisfies CanvasBlockPainters;
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const draw = (height: number): string[] => {
      painted.length = 0;
      const paragraph = createEditorParagraphFromRuns(
        [{ ...head, height }, tail].map((textBox) => ({ text: "\uFFFC", textBox })),
      );
      const editor = createEditorStateFromDocument(createEditorDocument([paragraph]));
      renderTextBoxContent(ctx, tail, editor, 0, 0, 200, 100, 0, vi.fn(), painters);
      return painted;
    };
    expect(draw(32)).toEqual(["Second"]);
    expect(draw(100)).toEqual([]);
  });

  it("computes top, centered and bottom offsets", () => {
    const base = makeTextBox("t");
    expect(resolveTextBoxVerticalOffset(base, 30, 100)).toBe(0);
    expect(
      resolveTextBoxVerticalOffset({ ...base, body: { anchor: "ctr" } }, 30, 100),
    ).toBe(35);
    expect(
      resolveTextBoxVerticalOffset({ ...base, body: { anchor: "b" } }, 30, 100),
    ).toBe(70);
    expect(
      resolveTextBoxVerticalOffset({ ...base, body: { anchor: "ctr" } }, 130, 100),
    ).toBe(0);
  });

  it("offsets canvas text box content for each anchor", () => {
    const origins: number[] = [];
    const painters = {
      drawParagraph: (
        _ctx: unknown,
        _p: unknown,
        _lines: unknown,
        _state: unknown,
        _x: number,
        originY: number,
      ) => {
        origins.push(originY);
      },
      drawTable: vi.fn(),
    } as unknown as CanvasBlockPainters;
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    for (const anchor of ["t", "ctr", "b"]) {
      renderTextBoxContent(
        ctx,
        makeTextBox(anchor),
        state(),
        0,
        0,
        200,
        100,
        0,
        () => {},
        painters,
      );
    }
    expect(origins[0]).toBe(0);
    expect(origins[1]).toBeGreaterThan(origins[0]!);
    expect(origins[2]).toBeGreaterThan(origins[1]!);
    expect(origins[2]! - origins[1]!).toBeCloseTo(origins[1]! - origins[0]!, 4);
  });
});
