import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { renderTextBoxContent } from "@/ui/canvas/canvasTextBoxPainter.js";
import type { CanvasBlockPainters } from "@/ui/canvas/canvasBlockPainters.js";
import type { EditorTextBoxData } from "@/core/model.js";

function fakeContext() {
  let tx = 0;
  let ty = 0;
  let rotation = 0;
  const stack: Array<{ tx: number; ty: number; rotation: number }> = [];
  let alpha = 1;
  const draws: Array<{
    text: string;
    x: number;
    y: number;
    rotation: number;
    alpha: number;
  }> = [];
  const ctx = {
    save: vi.fn(() => stack.push({ tx, ty, rotation })),
    restore: vi.fn(() => {
      const previous = stack.pop();
      if (previous) ({ tx, ty, rotation } = previous);
    }),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    translate: vi.fn((x: number, y: number) => {
      tx += x;
      ty += y;
    }),
    rotate: vi.fn((angle: number) => {
      rotation += angle;
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      draws.push({ text, x: tx + x, y: ty + y, rotation, alpha });
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
  };
  Object.defineProperty(ctx, "globalAlpha", {
    get: () => alpha,
    set: (value: number) => {
      alpha = value;
    },
  });
  return { ctx, draws };
}

const painters = {} as CanvasBlockPainters;

function warpedTextBox(preset: string): EditorTextBoxData {
  return {
    width: 200,
    height: 80,
    body: { paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0 },
    blocks: [createEditorParagraphFromRuns([{ text: "WAVE" }])],
    textWarp: { preset },
  };
}

function state() {
  return createEditorStateFromDocument(
    createEditorDocument([createEditorParagraphFromRuns([{ text: "x" }])]),
  );
}

describe("canvas a:prstTxWarp text boxes", () => {
  it("paints glyphs along the warped curve with rotation", () => {
    const { ctx, draws } = fakeContext();
    renderTextBoxContent(
      ctx as unknown as CanvasRenderingContext2D,
      warpedTextBox("textArchUp"),
      state(),
      0,
      0,
      200,
      80,
      0,
      () => {},
      painters,
    );
    expect(draws.map((draw) => draw.text)).toEqual(["W", "A", "V", "E"]);
    const ys = draws.map((draw) => draw.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1);
    expect(draws.some((draw) => Math.abs(draw.rotation) > 0.01)).toBe(true);
  });

  it("fades glyphs across the box for textFadeRight", () => {
    const { ctx, draws } = fakeContext();
    renderTextBoxContent(
      ctx as unknown as CanvasRenderingContext2D,
      warpedTextBox("textFadeRight"),
      state(),
      0,
      0,
      200,
      80,
      0,
      () => {},
      painters,
    );
    const alphas = draws.map((draw) => draw.alpha);
    expect(alphas[0]).toBeGreaterThan(alphas[alphas.length - 1]!);
    expect(alphas.every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it("keeps plain warped glyphs on one baseline", () => {
    const { ctx, draws } = fakeContext();
    renderTextBoxContent(
      ctx as unknown as CanvasRenderingContext2D,
      warpedTextBox("textPlain"),
      state(),
      0,
      0,
      200,
      80,
      0,
      () => {},
      painters,
    );
    expect(draws.map((draw) => draw.text)).toEqual(["W", "A", "V", "E"]);
    expect(new Set(draws.map((draw) => draw.y)).size).toBe(1);
    expect(draws.every((draw) => draw.rotation === 0)).toBe(true);
  });
});
