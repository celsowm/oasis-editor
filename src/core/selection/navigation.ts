import type { EditorSelection, EditorState } from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphText,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { nextGraphemeOffset } from "@/core/text/graphemeNavigation.js";
import {
  rubyRangeAtOffset,
  snapRubyOffset,
} from "@/core/document/rubyBoundaries.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  collapseToBoundary,
  getFocusParagraph,
  withSelection,
} from "./rangeEditing.js";

function setStateSelection(
  state: EditorState,
  selection: EditorSelection,
): EditorState {
  return {
    document: state.document,
    selection,
  };
}

export function moveVertical(state: EditorState, delta: -1 | 1): EditorState {
  if (!isSelectionCollapsed(state.selection)) {
    return collapseToBoundary(state, delta < 0 ? "start" : "end");
  }

  const { paragraphs, index, offset } = getFocusParagraph(state);
  const nextIndex = index + delta;

  if (nextIndex < 0 || nextIndex >= paragraphs.length) {
    return state;
  }

  const nextParagraph = paragraphs[nextIndex];
  return setStateSelection(
    state,
    withSelection(
      paragraphOffsetToPosition(
        nextParagraph,
        snapRubyOffset(
          nextParagraph,
          Math.min(offset, getParagraphLength(nextParagraph)),
        ),
      ),
    ),
  );
}

export function moveFocusHorizontally(
  state: EditorState,
  delta: -1 | 1,
): EditorState {
  const {
    paragraphs,
    paragraph,
    index,
    offset: paragraphOffset,
  } = getFocusParagraph(state);
  const paragraphLength = getParagraphLength(paragraph);

  // Grapheme boundaries keep a caret out of surrogate pairs, combining
  // sequences and emoji ZWJ groups while preserving code-unit offsets.
  const ruby = rubyRangeAtOffset(
    paragraph,
    paragraphOffset,
    delta < 0 ? "right" : "left",
  );
  const grapheme =
    (ruby ? (delta < 0 ? ruby.start : ruby.end) : undefined) ??
    nextGraphemeOffset(getParagraphText(paragraph), paragraphOffset, delta);
  if (grapheme !== undefined && grapheme >= 0 && grapheme <= paragraphLength) {
    return setStateSelection(state, {
      anchor: state.selection.anchor,
      focus: paragraphOffsetToPosition(paragraph, grapheme),
    });
  }

  if (delta < 0 && index > 0) {
    const previousParagraph = paragraphs[index - 1];
    return setStateSelection(state, {
      anchor: state.selection.anchor,
      focus: paragraphOffsetToPosition(
        previousParagraph,
        getParagraphLength(previousParagraph),
      ),
    });
  }

  if (delta > 0 && index < paragraphs.length - 1) {
    const nextParagraph = paragraphs[index + 1];
    return setStateSelection(state, {
      anchor: state.selection.anchor,
      focus: paragraphOffsetToPosition(nextParagraph, 0),
    });
  }

  return state;
}

export function moveFocusVertical(
  state: EditorState,
  delta: -1 | 1,
): EditorState {
  const {
    paragraphs,
    index,
    offset: paragraphOffset,
  } = getFocusParagraph(state);
  const nextIndex = index + delta;

  if (nextIndex < 0 || nextIndex >= paragraphs.length) {
    return state;
  }

  const nextParagraph = paragraphs[nextIndex];
  return setStateSelection(state, {
    anchor: state.selection.anchor,
    focus: paragraphOffsetToPosition(
      nextParagraph,
      snapRubyOffset(
        nextParagraph,
        Math.min(paragraphOffset, getParagraphLength(nextParagraph)),
      ),
    ),
  });
}
