import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunImage,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorState,
} from "@/core/model.js";
import { moveSelectedFloatingImageBy } from "@/core/commands/image.js";
import { EMU_PER_PX } from "@/core/units.js";

function imageState(image: EditorImageRunData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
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

function floatingImage(): EditorImageRunData {
  return {
    src: "asset:1",
    width: 200,
    height: 100,
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
  };
}

function selectedImage(state: EditorState): EditorImageRunData {
  return getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
}

describe("free floating image translation", () => {
  it("moves both offsets by the page-space delta", () => {
    const next = moveSelectedFloatingImageBy(imageState(floatingImage()), 15, -7);
    const floating = selectedImage(next).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(25 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(13 * EMU_PER_PX, 6);
  });

  it("keeps the selection while translating", () => {
    const state = imageState(floatingImage());
    const next = moveSelectedFloatingImageBy(state, 1, 1);
    expect(next.selection).toEqual(state.selection);
  });

  it("leaves inline images untouched", () => {
    const inline = { src: "asset:1", width: 200, height: 100 };
    const state = imageState(inline);
    expect(moveSelectedFloatingImageBy(state, 10, 10)).toBe(state);
  });

  it("is a no-op for zero or non-finite deltas", () => {
    const state = imageState(floatingImage());
    expect(moveSelectedFloatingImageBy(state, 0, 0)).toBe(state);
    expect(moveSelectedFloatingImageBy(state, Number.NaN, 4)).toBe(state);
    expect(moveSelectedFloatingImageBy(state, 4, Number.POSITIVE_INFINITY)).toBe(
      state,
    );
  });
});
