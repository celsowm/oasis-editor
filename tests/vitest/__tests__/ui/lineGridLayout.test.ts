import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { getDocumentSections, type EditorParagraphStyle } from "@/core/model.js";

function layoutHeight(style: EditorParagraphStyle): number {
  const paragraph = createEditorParagraphFromRuns([{ text: "grid line" }]);
  paragraph.style = { spacingBefore: 0, spacingAfter: 0, ...style };
  const layout = projectDocumentLayout(createEditorDocument([paragraph]));
  const block = layout.pages[0]!.blocks[0]!;
  return block.layout!.lines.reduce((sum, line) => sum + line.height, 0);
}

describe("line grid layout", () => {
  it("rounds an automatic line up to a multiple of the pitch", () => {
    const plain = layoutHeight({});
    const gridded = layoutHeight({ lineGridPitch: 40, lineGridType: "lines" });
    expect(gridded).toBe(Math.ceil(plain / 40) * 40);
    expect(gridded).toBeGreaterThan(plain);
  });

  it("leaves paragraphs that opt out with snapToGrid=false unchanged", () => {
    expect(
      layoutHeight({ lineGridPitch: 40, lineGridType: "lines", snapToGrid: false }),
    ).toBe(layoutHeight({}));
  });

  it("applies the section grid to a paragraph that has no pitch of its own", () => {
    const build = (grid: boolean) => {
      const paragraph = createEditorParagraphFromRuns([{ text: "pasted" }]);
      paragraph.style = { spacingBefore: 0, spacingAfter: 0 };
      const document = createEditorDocument([paragraph]);
      const [section] = getDocumentSections(document);
      document.sections = [
        { ...section!, ...(grid ? { lineGrid: { pitch: 40, type: "lines" } } : {}) },
      ];
      const block = projectDocumentLayout(document).pages[0]!.blocks[0]!;
      return block.layout!.lines.reduce((sum, line) => sum + line.height, 0);
    };
    expect(build(true) % 40).toBe(0);
    expect(build(true)).toBeGreaterThan(build(false));
  });
});
