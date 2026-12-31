import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";

function paragraph(text: string, pageBreakBefore = false) {
  const p = createEditorParagraphFromRuns([{ text }]);
  p.style = {
    indentLeft: 72,
    mirrorIndents: true,
    ...(pageBreakBefore ? { pageBreakBefore: true } : {}),
  };
  return p;
}

describe("mirrored paragraph indents", () => {
  it("swaps left and right indents on even pages", () => {
    const document = createEditorDocument([
      paragraph("odd page"),
      paragraph("even page", true),
    ]);
    const layout = projectDocumentLayout(document);
    expect(layout.pages).toHaveLength(2);
    const oddLine = layout.pages[0]!.blocks[0]!.layout!.lines[0]!;
    const evenLine = layout.pages[1]!.blocks[0]!.layout!.lines[0]!;
    // 72 pt = 96 px on the left of odd pages; on even pages the outside
    // indent is 0 on the left, so the text starts 96 px further left.
    expect(oddLine.slots[0]!.left).toBeCloseTo(72, 1);
    expect(evenLine.slots[0]!.left).toBeCloseTo(0, 1);
  });

  it("does not mirror when the flag is off", () => {
    const first = paragraph("odd");
    const second = paragraph("even", true);
    second.style = { ...second.style, mirrorIndents: false };
    const layout = projectDocumentLayout(createEditorDocument([first, second]));
    expect(
      layout.pages[1]!.blocks[0]!.layout!.lines[0]!.slots[0]!.left,
    ).toBeCloseTo(72, 1);
  });
});
