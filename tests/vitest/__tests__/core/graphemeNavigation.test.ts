import { describe, expect, it } from "vitest";
import {
  graphemeStarts,
  nextGraphemeOffset,
} from "@/core/text/graphemeNavigation.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { moveFocusHorizontally } from "@/core/selection/navigation.js";
import {
  moveSelectionLeft,
  moveSelectionRight,
} from "@/core/commands/selection.js";

describe("grapheme-safe navigation (OX-032 slice A)", () => {
  it("does not split emoji ZWJ sequences or surrogate pairs", () => {
    const family = "👨‍👩‍👧‍👦";
    const text = `a${family}b`;
    const starts = graphemeStarts(text);
    expect(starts).toEqual([0, 1, 1 + family.length]);
    expect(nextGraphemeOffset(text, 1, 1)).toBe(1 + family.length);
    expect(nextGraphemeOffset(text, 1 + family.length, -1)).toBe(1);
  });

  it("keeps combining marks with their base", () => {
    const text = "e\u0301x";
    expect(graphemeStarts(text)).toEqual([0, 2]);
    expect(nextGraphemeOffset(text, 0, 1)).toBe(2);
  });

  it("moves the editor caret over a whole grapheme cluster", () => {
    const family = "👨‍👩‍👧‍👦";
    const paragraph = createEditorParagraph(`a${family}b`);
    let state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const position = paragraphOffsetToPosition(paragraph, 1);
    state = {
      ...state,
      selection: { anchor: position, focus: position },
    };
    const moved = moveFocusHorizontally(state, 1);
    expect(moved.selection.focus.offset).toBe(1 + family.length);
  });

  it("moves a collapsed selection over a whole grapheme cluster", () => {
    const family = "👨‍👩‍👧‍👦";
    const paragraph = createEditorParagraph(`a${family}b`);
    let state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const position = paragraphOffsetToPosition(paragraph, 1);
    state = {
      ...state,
      selection: { anchor: position, focus: position },
    };
    const moved = moveSelectionRight(state);
    expect(moved.selection.focus.offset).toBe(1 + family.length);
    expect(moveSelectionLeft(moved).selection.focus.offset).toBe(1);
  });

  it("reports out-of-range movement deterministically", () => {
    expect(nextGraphemeOffset("ab", 0, -1)).toBeUndefined();
    expect(nextGraphemeOffset("ab", 2, 1)).toBeUndefined();
    expect(nextGraphemeOffset("", 0, 1)).toBeUndefined();
    expect(graphemeStarts("")).toEqual([0]);
  });
});
