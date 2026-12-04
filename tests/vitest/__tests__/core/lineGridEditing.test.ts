import { describe, expect, it } from "vitest";
import { createEditorStateFromTexts } from "@/core/editorState.js";
import { splitBlockAtSelection } from "@/core/commands/block.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import { createCollapsedSelection } from "@/core/selection.js";

describe("line grid while editing", () => {
  it("a paragraph split keeps the section line-grid pitch on both halves", () => {
    const state = createEditorStateFromTexts(["hello world"]);
    const paragraph = getParagraphs(state)[0]!;
    paragraph.style = { ...paragraph.style, lineGridPitch: 24, lineGridType: "lines" };
    const split = splitBlockAtSelection({
      ...state,
      selection: createCollapsedSelection(paragraphOffsetToPosition(paragraph, 5)),
    });
    const paragraphs = getParagraphs(split);
    expect(paragraphs).toHaveLength(2);
    for (const p of paragraphs) {
      expect(p.style?.lineGridPitch).toBe(24);
      expect(p.style?.lineGridType).toBe("lines");
    }
  });
});
