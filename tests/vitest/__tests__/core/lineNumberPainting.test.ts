import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { getDocumentSections } from "@/core/model.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";

function recordingContext(texts: Array<{ text: string; x: number }>) {
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, key) => {
      if (key === "fillText") {
        return (text: string, x: number) => {
          texts.push({ text, x });
        };
      }
      if (key === "measureText") return () => ({ width: 8 });
      if (key === "font" || key === "fillStyle" || key === "strokeStyle")
        return "";
      if (key === "canvas") return { width: 800, height: 1000 };
      return () => undefined;
    },
    set: () => true,
  });
}

describe("line number painting", () => {
  it("paints each label right-aligned at the margin gap and nothing else for unlabelled lines", () => {
    const paragraph = createEditorParagraph("first line");
    const document = createEditorDocument([paragraph]);
    const [base] = getDocumentSections(document);
    document.sections = [
      {
        ...base!,
        lineNumbering: { countBy: 1, start: 4, distance: 30, restart: "newPage" },
      },
    ];
    const state = createEditorStateFromDocument(document);
    const layout = projectDocumentLayout(state.document);
    const block = layout.pages[0]!.blocks[0]!;
    const texts: Array<{ text: string; x: number }> = [];
    drawParagraph(
      recordingContext(texts),
      block.sourceBlock as never,
      block.layout!.lines,
      state,
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    // start is the value before the first label, so the first line reads 5.
    expect(texts.find((t) => t.text === "5")).toEqual({ text: "5", x: 70 });
  });
});
