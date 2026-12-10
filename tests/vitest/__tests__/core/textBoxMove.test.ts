import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorTextBoxData,
} from "@/core/model.js";
import { moveSelectedFloatingTextBoxBy } from "@/core/commands/textBox.js";
import { EMU_PER_PX } from "@/core/units.js";

function floatingBox(): EditorTextBoxData {
  return {
    width: 150,
    height: 100,
    blocks: [],
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
  };
}

function buildState(textBox: EditorTextBoxData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", textBox },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

function selectedBox(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

describe("free floating text box translation", () => {
  it("moves both offsets by the page-space delta", () => {
    const next = moveSelectedFloatingTextBoxBy(
      buildState(floatingBox()),
      15,
      -7,
    );
    const floating = selectedBox(next).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(25 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(13 * EMU_PER_PX, 6);
  });

  it("keeps the object selected and leaves sibling runs alone", () => {
    const next = moveSelectedFloatingTextBoxBy(
      buildState(floatingBox()),
      5,
      5,
    );
    const paragraph = getParagraphs(next)[0]!;
    expect(paragraph.runs[1]!.kind).toBe("text");
    expect(next.selection.anchor.paragraphId).toBe(paragraph.id);
  });

  it("is identity for inline boxes", () => {
    const state = buildState({ width: 150, height: 100, blocks: [] });
    expect(moveSelectedFloatingTextBoxBy(state, 10, 10)).toBe(state);
  });

  it("is identity for zero or non-finite deltas", () => {
    const state = buildState(floatingBox());
    expect(moveSelectedFloatingTextBoxBy(state, 0, 0)).toBe(state);
    expect(moveSelectedFloatingTextBoxBy(state, Number.NaN, 1)).toBe(state);
    expect(moveSelectedFloatingTextBoxBy(state, 1, Number.POSITIVE_INFINITY)).toBe(
      state,
    );
  });

  it("does not translate an aligned axis without materializing it", () => {
    const box = floatingBox();
    box.floating!.positionH = {
      relativeFrom: "column",
      align: "center",
      offset: 10 * EMU_PER_PX,
    };
    const next = moveSelectedFloatingTextBoxBy(buildState(box), 15, 0);
    const floating = selectedBox(next).floating!;
    expect(floating.positionH?.align).toBe("center");
    expect(floating.positionH?.offset).toBeCloseTo(10 * EMU_PER_PX, 6);
  });
});
