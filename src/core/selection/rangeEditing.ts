import { replaceInlineContentControlText } from "@/core/document/inlineContentControlEdit.js";
import { snapRubyOffset } from "@/core/document/rubyBoundaries.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { validateContentControlLocks } from "@/core/document/contentControlTransactions.js";
import {
  fieldSelectionProtected,
  fieldInlineSelectionProtected,
  fieldInlineRangeProtected,
  hasFieldMarkers,
  fieldRangeProtected,
  mapFieldAdjacentRuns,
} from "@/core/document/fieldMutation.js";
import type {
  EditorParagraphNode,
  EditorPosition,
  EditorSelection,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import {
  createCollapsedSelection,
  findParagraphIndex,
  normalizeSelection,
} from "@/core/selection.js";
import { cloneParagraph, cloneParagraphs } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  buildParagraphFromRuns,
  sliceRuns,
} from "@/core/document/paragraphRuns.js";

export function withSelection(position: EditorPosition): EditorSelection {
  return createCollapsedSelection(position);
}

export function getFocusParagraph(state: EditorState): {
  paragraph: EditorParagraphNode;
  paragraphs: EditorParagraphNode[];
  index: number;
  offset: number;
} {
  const paragraphs = getParagraphs(state);
  const index = findParagraphIndex(
    paragraphs,
    state.selection.focus.paragraphId,
  );
  const paragraph = paragraphs[index];
  const focus = paragraphOffsetToPosition(
    paragraph,
    snapRubyOffset(
      paragraph,
      positionToParagraphOffset(paragraph, state.selection.focus),
    ),
  );
  return {
    paragraph,
    paragraphs,
    index,
    offset: positionToParagraphOffset(paragraph, focus),
  };
}

export function deleteSelectionRange(state: EditorState): EditorState {
  return validateContentControlLocks(state, deleteSelectionRangeImpl(state));
}

function deleteSelectionRangeImpl(state: EditorState): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const paragraphs = getParagraphs(state);
  const normalized = normalizeSelection(state, paragraphs);
  if (
    normalized.isCollapsed ||
    (state.trackChangesEnabled
      ? fieldSelectionProtected(state)
      : fieldInlineSelectionProtected(state))
  ) {
    return state;
  }

  const controlEdit = replaceInlineContentControlText(state, "");
  if (controlEdit) return controlEdit;

  if (state.trackChangesEnabled) {
    const revisionId = `rev:${Math.random().toString(36).slice(2, 9)}`;
    const author = "User";
    const date = Date.now();

    const nextParagraphs = paragraphs.map(
      (paragraph, paragraphIndex): EditorParagraphNode => {
        if (
          paragraphIndex < normalized.startIndex ||
          paragraphIndex > normalized.endIndex
        ) {
          return cloneParagraph(paragraph);
        }

        const startOffset =
          paragraphIndex === normalized.startIndex
            ? normalized.startParagraphOffset
            : 0;
        const endOffset =
          paragraphIndex === normalized.endIndex
            ? normalized.endParagraphOffset
            : getParagraphLength(paragraph);

        return mapRunsInRange(paragraph, startOffset, endOffset, (run) => {
          if (run.revision?.type === "insert") {
            return { ...run, text: "" };
          }
          return {
            ...run,
            revision: { id: revisionId, type: "delete", author, date },
          };
        });
      },
    );

    return cloneStateWithParagraphs(
      state,
      nextParagraphs,
      withSelection(normalized.start),
    );
  }

  const startParagraph = paragraphs[normalized.startIndex];
  const endParagraph = paragraphs[normalized.endIndex];
  const startOffset = positionToParagraphOffset(
    startParagraph,
    normalized.start,
  );
  const endOffset = positionToParagraphOffset(endParagraph, normalized.end);
  const mergedParagraph = buildParagraphFromRuns(
    startParagraph,
    normalized.startIndex === normalized.endIndex &&
      hasFieldMarkers(startParagraph)
      ? mapFieldAdjacentRuns(startParagraph, startOffset, endOffset, () => null)
      : [
          ...sliceRuns(startParagraph, 0, startOffset),
          ...sliceRuns(
            endParagraph,
            endOffset,
            getParagraphLength(endParagraph),
          ),
        ],
  );

  const nextParagraphs = [
    ...cloneParagraphs(paragraphs.slice(0, normalized.startIndex)),
    mergedParagraph,
    ...cloneParagraphs(paragraphs.slice(normalized.endIndex + 1)),
  ];

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(mergedParagraph, startOffset)),
  );
}

export function mapRunsInRange(
  paragraph: EditorParagraphNode,
  startOffset: number,
  endOffset: number,
  mapper: (run: EditorTextRun) => EditorTextRun,
): EditorParagraphNode {
  if (hasFieldMarkers(paragraph)) {
    if (fieldRangeProtected(paragraph, startOffset, endOffset))
      return paragraph;
    return buildParagraphFromRuns(
      paragraph,
      mapFieldAdjacentRuns(paragraph, startOffset, endOffset, mapper),
    );
  }
  return buildParagraphFromRuns(paragraph, [
    ...sliceRuns(paragraph, 0, startOffset),
    ...sliceRuns(paragraph, startOffset, endOffset).map(mapper),
    ...sliceRuns(paragraph, endOffset, getParagraphLength(paragraph)),
  ]);
}

/** Formatting callers with a story-aware selection gate may map an adjacent
 * range in an otherwise unbalanced paragraph. Never rely on local markers:
 * interior cached paragraphs of a multiparagraph field may have none. */
export function mapRunsInStoryRange(
  state: EditorState,
  paragraph: EditorParagraphNode,
  startOffset: number,
  endOffset: number,
  mapper: (run: EditorTextRun) => EditorTextRun,
): EditorParagraphNode {
  if (fieldInlineRangeProtected(state, paragraph, startOffset, endOffset))
    return paragraph;
  return hasFieldMarkers(paragraph)
    ? buildParagraphFromRuns(
        paragraph,
        mapFieldAdjacentRuns(paragraph, startOffset, endOffset, mapper),
      )
    : mapRunsInRange(paragraph, startOffset, endOffset, mapper);
}

export function preserveSelectionByParagraphOffsets(
  paragraphs: EditorParagraphNode[],
  normalized: ReturnType<typeof normalizeSelection>,
): EditorSelection {
  const startParagraph = paragraphs[normalized.startIndex]!;
  const endParagraph = paragraphs[normalized.endIndex]!;

  return {
    anchor: paragraphOffsetToPosition(
      startParagraph,
      normalized.startParagraphOffset,
    ),
    focus: paragraphOffsetToPosition(
      endParagraph,
      normalized.endParagraphOffset,
    ),
  };
}

export function collapseToBoundary(
  state: EditorState,
  direction: "start" | "end",
): EditorState {
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) {
    return state;
  }

  return {
    document: state.document,
    selection: withSelection(
      direction === "start" ? normalized.start : normalized.end,
    ),
  };
}
