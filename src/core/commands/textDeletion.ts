import { replaceInlineContentControlText } from "@/core/document/inlineContentControlEdit.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import {
  hasFieldMarkers,
  hasUnresolvedFieldStory,
  fieldParagraphJoinProtected,
  fieldParagraphJoinAffinity,
  fieldInlineRangeProtected,
  mapFieldAdjacentRuns,
} from "@/core/document/fieldMutation.js";
import { tryDeleteOpaqueObject } from "./opaqueDeletion.js";
import { rubyRangeAtOffset } from "@/core/document/rubyBoundaries.js";
import type {
  EditorState,
  EditorTextRun,
  EditorParagraphNode,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
  paragraphOffsetToFieldPosition,
} from "@/core/model.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  getStyleAtOffset,
  sliceRuns,
  buildParagraphFromRuns,
} from "@/core/document/paragraphRuns.js";
import { cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";

/**
 * Removes `count` UTF-16 code units immediately before the caret, inside the
 * focused paragraph only.
 *
 * Unlike `deleteBackward` this never marks revisions when track changes is on
 * and never merges paragraphs: it exists to retract IME composition previews,
 * which are provisional text the user has not committed yet.
 */
export function deleteCharsBackwardRaw(
  state: EditorState,
  count: number,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  if (count <= 0) {
    return state;
  }

  const { paragraph, index, offset } = getFocusParagraph(state);
  if (offset < count) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const start = offset - count;
  if (
    rubyRangeAtOffset(paragraph, start) ||
    rubyRangeAtOffset(paragraph, offset, "right")
  )
    return state;
  if (fieldInlineRangeProtected(state, paragraph, start, offset)) return state;
  const controlEdit = replaceInlineContentControlText(state, "", {
    range: [start, offset],
  });
  if (controlEdit) return controlEdit;
  const nextParagraph = buildParagraphFromRuns(
    paragraph,
    hasFieldMarkers(paragraph)
      ? mapFieldAdjacentRuns(paragraph, start, offset, () => null)
      : [
          ...sliceRuns(paragraph, 0, start),
          ...sliceRuns(paragraph, offset, getParagraphLength(paragraph)),
        ],
    getStyleAtOffset(paragraph, start),
  );
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : candidate,
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(nextParagraph, start)),
  );
}

export function deleteBackward(state: EditorState): EditorState {
  return applyCoreContentControlEdit(state, deleteBackwardImpl(state));
}

function deleteBackwardImpl(state: EditorState): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const opaqueDeletion = tryDeleteOpaqueObject(state, "backward");
  if (opaqueDeletion !== undefined) return opaqueDeletion;
  if (!isSelectionCollapsed(state.selection)) {
    return deleteSelectionRange(state);
  }

  const { paragraph, index, offset } = getFocusParagraph(state);
  const paragraphs = getParagraphs(state);

  const rubyBefore = rubyRangeAtOffset(paragraph, offset, "right");
  if (rubyBefore) {
    return deleteSelectionRange({
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, rubyBefore.start),
        focus: paragraphOffsetToPosition(paragraph, rubyBefore.end),
      },
    });
  }

  if (offset > 0) {
    if (
      (state.trackChangesEnabled && hasUnresolvedFieldStory(state)) ||
      fieldInlineRangeProtected(state, paragraph, offset - 1, offset)
    )
      return state;
    const controlEdit = replaceInlineContentControlText(state, "", {
      range: [offset - 1, offset],
    });
    if (controlEdit) return controlEdit;
    if (hasFieldMarkers(paragraph)) {
      // Reuse selection deletion so tracked and ordinary adjacent edits
      // have exactly the same zero-width preservation policy.
      const selected = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(paragraph, offset - 1),
          focus: paragraphOffsetToPosition(paragraph, offset),
        },
      };
      return deleteSelectionRange(selected);
    }
    if (state.trackChangesEnabled) {
      const runs = paragraph.runs;
      let consumed = 0;
      let targetRunIndex = -1;
      let runOffset = -1;
      for (let i = 0; i < runs.length; i += 1) {
        const nextConsumed = consumed + runs[i].text.length;
        if (offset <= nextConsumed) {
          targetRunIndex = i;
          runOffset = offset - consumed;
          break;
        }
        consumed = nextConsumed;
      }

      if (targetRunIndex !== -1) {
        const targetRun = runs[targetRunIndex];
        // If we are deleting an "insert" revision, just remove the character
        if (targetRun.revision?.type === "insert") {
          const nextRuns = [
            ...sliceRuns(paragraph, 0, offset - 1),
            ...sliceRuns(paragraph, offset, getParagraphLength(paragraph)),
          ];
          const nextParagraph = buildParagraphFromRuns(paragraph, nextRuns);
          const nextParagraphs = paragraphs.map(
            (candidate, candidateIndex): EditorParagraphNode =>
              candidateIndex === index ? nextParagraph : candidate,
          );
          return cloneStateWithParagraphs(
            state,
            nextParagraphs,
            withSelection(paragraphOffsetToPosition(nextParagraph, offset - 1)),
          );
        }

        // Otherwise, split and mark as "delete"
        const charToDelete = targetRun.text[runOffset - 1];
        const deletionRun: EditorTextRun = {
          id: `run:${Math.random().toString(36).slice(2, 9)}`,
          text: charToDelete,
          kind: "text",
          styles: { ...targetRun.styles },
          revision: {
            id: `rev:${Math.random().toString(36).slice(2, 9)}`,
            type: "delete",
            author: "User",
            date: Date.now(),
          },
        };

        const nextRuns = [
          ...sliceRuns(paragraph, 0, offset - 1),
          deletionRun,
          ...sliceRuns(paragraph, offset, getParagraphLength(paragraph)),
        ];
        const nextParagraph = buildParagraphFromRuns(paragraph, nextRuns);
        const nextParagraphs = paragraphs.map(
          (candidate, candidateIndex): EditorParagraphNode =>
            candidateIndex === index ? nextParagraph : candidate,
        );
        return cloneStateWithParagraphs(
          state,
          nextParagraphs,
          withSelection(paragraphOffsetToPosition(nextParagraph, offset - 1)),
        );
      }
    }

    const nextParagraph = buildParagraphFromRuns(
      paragraph,
      [
        ...sliceRuns(paragraph, 0, offset - 1),
        ...sliceRuns(paragraph, offset, getParagraphLength(paragraph)),
      ],
      getStyleAtOffset(paragraph, offset - 1),
    );
    const nextParagraphs = paragraphs.map(
      (candidate, candidateIndex): EditorParagraphNode =>
        candidateIndex === index ? nextParagraph : candidate,
    );

    return cloneStateWithParagraphs(
      state,
      nextParagraphs,
      withSelection(paragraphOffsetToPosition(nextParagraph, offset - 1)),
    );
  }

  if (index === 0) {
    return state;
  }

  const previousParagraph = paragraphs[index - 1];
  if (fieldParagraphJoinProtected(state, previousParagraph, paragraph))
    return state;
  const mergedParagraph = buildParagraphFromRuns(previousParagraph, [
    ...previousParagraph.runs.map(cloneRun),
    ...paragraph.runs.map(cloneRun),
  ]);
  const nextParagraphs = [
    ...paragraphs.slice(0, index - 1),
    mergedParagraph,
    ...paragraphs.slice(index + 1),
  ];

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(
      paragraphOffsetToFieldPosition(
        mergedParagraph,
        getParagraphLength(previousParagraph),
        fieldParagraphJoinAffinity(previousParagraph, paragraph),
      ),
    ),
  );
}

export function deleteForward(state: EditorState): EditorState {
  return applyCoreContentControlEdit(state, deleteForwardImpl(state));
}

function deleteForwardImpl(state: EditorState): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const opaqueDeletion = tryDeleteOpaqueObject(state, "forward");
  if (opaqueDeletion !== undefined) return opaqueDeletion;
  if (!isSelectionCollapsed(state.selection)) {
    return deleteSelectionRange(state);
  }

  const { paragraph, index, offset } = getFocusParagraph(state);
  const paragraphs = getParagraphs(state);

  const rubyAfter = rubyRangeAtOffset(paragraph, offset, "left");
  if (rubyAfter) {
    return deleteSelectionRange({
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, rubyAfter.start),
        focus: paragraphOffsetToPosition(paragraph, rubyAfter.end),
      },
    });
  }

  if (offset < getParagraphLength(paragraph)) {
    if (
      (state.trackChangesEnabled && hasUnresolvedFieldStory(state)) ||
      fieldInlineRangeProtected(state, paragraph, offset, offset + 1)
    )
      return state;
    const controlEdit = replaceInlineContentControlText(state, "", {
      range: [offset, offset + 1],
    });
    if (controlEdit) return controlEdit;
    if (hasFieldMarkers(paragraph)) {
      // Reuse selection deletion so tracked and ordinary adjacent edits
      // have exactly the same zero-width preservation policy.
      const selected = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(paragraph, offset),
          focus: paragraphOffsetToPosition(paragraph, offset + 1),
        },
      };
      return deleteSelectionRange(selected);
    }
    if (state.trackChangesEnabled) {
      const runs = paragraph.runs;
      let consumed = 0;
      let targetRunIndex = -1;
      let runOffset = -1;
      for (let i = 0; i < runs.length; i += 1) {
        const nextConsumed = consumed + runs[i].text.length;
        if (offset < nextConsumed) {
          targetRunIndex = i;
          runOffset = offset - consumed;
          break;
        }
        consumed = nextConsumed;
      }

      if (targetRunIndex !== -1) {
        const targetRun = runs[targetRunIndex];
        // If we are deleting an "insert" revision, just remove the character
        if (targetRun.revision?.type === "insert") {
          const nextRuns = [
            ...sliceRuns(paragraph, 0, offset),
            ...sliceRuns(paragraph, offset + 1, getParagraphLength(paragraph)),
          ];
          const nextParagraph = buildParagraphFromRuns(paragraph, nextRuns);
          const nextParagraphs = paragraphs.map(
            (candidate, candidateIndex): EditorParagraphNode =>
              candidateIndex === index ? nextParagraph : candidate,
          );
          return cloneStateWithParagraphs(
            state,
            nextParagraphs,
            withSelection(paragraphOffsetToPosition(nextParagraph, offset)),
          );
        }

        // Otherwise, split and mark as "delete"
        const charToDelete = targetRun.text[runOffset];
        const deletionRun: EditorTextRun = {
          id: `run:${Math.random().toString(36).slice(2, 9)}`,
          text: charToDelete,
          kind: "text",
          styles: { ...targetRun.styles },
          revision: {
            id: `rev:${Math.random().toString(36).slice(2, 9)}`,
            type: "delete",
            author: "User",
            date: Date.now(),
          },
        };

        const nextRuns = [
          ...sliceRuns(paragraph, 0, offset),
          deletionRun,
          ...sliceRuns(paragraph, offset + 1, getParagraphLength(paragraph)),
        ];
        const nextParagraph = buildParagraphFromRuns(paragraph, nextRuns);
        const nextParagraphs = paragraphs.map(
          (candidate, candidateIndex): EditorParagraphNode =>
            candidateIndex === index ? nextParagraph : candidate,
        );
        return cloneStateWithParagraphs(
          state,
          nextParagraphs,
          withSelection(paragraphOffsetToPosition(nextParagraph, offset)),
        );
      }
    }

    const nextParagraph = buildParagraphFromRuns(
      paragraph,
      [
        ...sliceRuns(paragraph, 0, offset),
        ...sliceRuns(paragraph, offset + 1, getParagraphLength(paragraph)),
      ],
      getStyleAtOffset(paragraph, offset),
    );
    const nextParagraphs = paragraphs.map(
      (candidate, candidateIndex): EditorParagraphNode =>
        candidateIndex === index ? nextParagraph : candidate,
    );

    return cloneStateWithParagraphs(
      state,
      nextParagraphs,
      withSelection(paragraphOffsetToPosition(nextParagraph, offset)),
    );
  }

  if (index >= paragraphs.length - 1) {
    return state;
  }

  const nextParagraph = paragraphs[index + 1];
  if (fieldParagraphJoinProtected(state, paragraph, nextParagraph))
    return state;
  const mergedParagraph = buildParagraphFromRuns(paragraph, [
    ...paragraph.runs.map(cloneRun),
    ...nextParagraph.runs.map(cloneRun),
  ]);
  const nextParagraphs = [
    ...paragraphs.slice(0, index),
    mergedParagraph,
    ...paragraphs.slice(index + 2),
  ];

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(
      paragraphOffsetToFieldPosition(
        mergedParagraph,
        offset,
        fieldParagraphJoinAffinity(paragraph, nextParagraph),
      ),
    ),
  );
}
