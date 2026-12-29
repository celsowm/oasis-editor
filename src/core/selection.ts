import type {
  EditorParagraphNode,
  EditorPosition,
  EditorSelection,
  EditorState,
} from "./model.js";
import {
  rubyRangeAtOffset,
  snapRubyOffset,
} from "./document/rubyBoundaries.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToFieldPosition,
  positionToParagraphOffset,
} from "./model.js";

export interface NormalizedEditorSelection {
  start: EditorPosition;
  end: EditorPosition;
  startIndex: number;
  endIndex: number;
  startParagraphOffset: number;
  endParagraphOffset: number;
  isCollapsed: boolean;
}

export function findParagraphIndex(
  paragraphs: EditorParagraphNode[],
  paragraphId: string,
): number {
  const index = paragraphs.findIndex(
    (paragraph): boolean => paragraph.id === paragraphId,
  );
  return index === -1 ? 0 : index;
}

export function findParagraphById(
  paragraphs: EditorParagraphNode[],
  paragraphId: string,
): EditorParagraphNode {
  return paragraphs[findParagraphIndex(paragraphs, paragraphId)];
}

export function clampOffset(
  offset: number,
  paragraph: EditorParagraphNode,
): number {
  return Math.max(0, Math.min(offset, getParagraphLength(paragraph)));
}

export function clampPosition(
  state: EditorState,
  position: EditorPosition,
): EditorPosition {
  const paragraphs = getParagraphs(state);
  const paragraph = findParagraphById(paragraphs, position.paragraphId);
  return clampPositionInParagraph(position, paragraph);
}

function clampPositionInParagraph(
  position: EditorPosition,
  paragraph: EditorParagraphNode,
): EditorPosition {
  const paragraphOffset = positionToParagraphOffset(paragraph, position);
  const run = paragraph.runs.find((r) => r.id === position.runId);
  const valid =
    position.paragraphId === paragraph.id &&
    !!run &&
    Number.isInteger(position.offset) &&
    position.offset >= 0 &&
    position.offset <= run.text.length;
  return paragraphOffsetToFieldPosition(
    paragraph,
    clampOffset(paragraphOffset, paragraph),
    valid ? position.fieldBoundaryAffinity : undefined,
  );
}

export function comparePositions(
  paragraphs: EditorParagraphNode[],
  left: EditorPosition,
  right: EditorPosition,
): number {
  const leftIndex = findParagraphIndex(paragraphs, left.paragraphId);
  const rightIndex = findParagraphIndex(paragraphs, right.paragraphId);

  if (leftIndex !== rightIndex) {
    return leftIndex - rightIndex;
  }

  const paragraph = paragraphs[leftIndex];
  return (
    positionToParagraphOffset(paragraph, left) -
    positionToParagraphOffset(paragraph, right)
  );
}

export function createCollapsedSelection(
  position: EditorPosition,
): EditorSelection {
  return {
    anchor: position,
    focus: position,
  };
}

export function isSelectionCollapsed(selection: EditorSelection): boolean {
  return (
    selection.anchor.paragraphId === selection.focus.paragraphId &&
    selection.anchor.runId === selection.focus.runId &&
    selection.anchor.offset === selection.focus.offset
  );
}

export function normalizeSelection(
  state: EditorState,
  providedParagraphs?: EditorParagraphNode[],
): NormalizedEditorSelection {
  const paragraphs = providedParagraphs ?? getParagraphs(state);
  const rawAnchorIndex = findParagraphIndex(
    paragraphs,
    state.selection.anchor.paragraphId,
  );
  const rawFocusIndex =
    state.selection.focus.paragraphId === state.selection.anchor.paragraphId
      ? rawAnchorIndex
      : findParagraphIndex(paragraphs, state.selection.focus.paragraphId);
  const anchorParagraph = paragraphs[rawAnchorIndex] ?? paragraphs[0];
  const focusParagraph = paragraphs[rawFocusIndex] ?? paragraphs[0];
  const anchor = clampPositionInParagraph(
    state.selection.anchor,
    anchorParagraph,
  );
  const focus = clampPositionInParagraph(state.selection.focus, focusParagraph);
  const anchorIndex = rawAnchorIndex;
  const focusIndex = rawFocusIndex;
  const comparison =
    anchorIndex !== focusIndex
      ? anchorIndex - focusIndex
      : positionToParagraphOffset(paragraphs[anchorIndex], anchor) -
        positionToParagraphOffset(paragraphs[focusIndex], focus);
  let start = comparison <= 0 ? anchor : focus;
  let end = comparison <= 0 ? focus : anchor;
  const startParagraph = paragraphs[comparison <= 0 ? anchorIndex : focusIndex];
  const endParagraph = paragraphs[comparison <= 0 ? focusIndex : anchorIndex];

  const rawStart = positionToParagraphOffset(startParagraph, start);
  const rawEnd = positionToParagraphOffset(endParagraph, end);
  const startOffset =
    comparison === 0
      ? snapRubyOffset(startParagraph, rawStart)
      : (rubyRangeAtOffset(startParagraph, rawStart)?.start ?? rawStart);
  const endOffset =
    comparison === 0
      ? startOffset
      : (rubyRangeAtOffset(endParagraph, rawEnd)?.end ?? rawEnd);
  if (startOffset !== rawStart)
    start = paragraphOffsetToFieldPosition(startParagraph, startOffset);
  if (endOffset !== rawEnd)
    end = paragraphOffsetToFieldPosition(endParagraph, endOffset);

  return {
    start,
    end,
    startIndex: comparison <= 0 ? anchorIndex : focusIndex,
    endIndex: comparison <= 0 ? focusIndex : anchorIndex,
    startParagraphOffset: startOffset,
    endParagraphOffset: endOffset,
    isCollapsed: comparison === 0,
  };
}
