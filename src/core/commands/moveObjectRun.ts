/**
 * Shared inline object-run moving for images and text boxes (OT-04).
 *
 * A floating object's anchor lives in a paragraph run. Reanchoring it to
 * another page is expressed as "move the replacement-character run to the
 * target paragraph, then patch its floating offsets". Both object kinds use
 * exactly the same run surgery, so it lives here instead of being duplicated.
 *
 * Pure model helpers: no DOM, no layout, no selection outside EditorState.
 */

import type {
  EditorImageRunData,
  EditorParagraphNode,
  EditorPosition,
  EditorState,
  EditorTextRun,
  EditorTextBoxData,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  getRunImage,
  getRunTextBox,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { findParagraphIndex } from "@/core/selection.js";
import {
  buildParagraphFromRuns,
  getStyleAtOffset,
  insertRunsAtOffset,
  sliceRuns,
} from "@/core/document/paragraphRuns.js";
import { withSelection } from "@/core/selection/rangeEditing.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";

export type ObjectRunKind = "image" | "textBox";

/** Reads the drawing payload of an object run, or `undefined` otherwise. */
export function readObjectRunPayload(
  run: EditorTextRun,
  kind: ObjectRunKind,
): EditorImageRunData | EditorTextBoxData | undefined {
  if (kind === "image") {
    return run.kind === "image" ? getRunImage(run) : undefined;
  }
  return run.kind === "textBox" ? getRunTextBox(run) : undefined;
}

/**
 * Moves the selected object run to `targetPosition`, keeping the object as the
 * only content at that offset. Returns the state unchanged when the target is
 * missing or already the object's own offset.
 */
export function moveSelectedObjectRunToPosition(
  state: EditorState,
  selected: SelectedObjectRun | null,
  kind: ObjectRunKind,
  targetPosition: EditorPosition,
): EditorState {
  if (!selected) {
    return state;
  }
  const payload = readObjectRunPayload(selected.run, kind);
  if (!payload) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const { paragraphIndex: sourceIndex, offset: sourceOffset } = selected;

  const targetIndex = findParagraphIndex(
    paragraphs,
    targetPosition.paragraphId,
  );
  if (targetIndex < 0) {
    return state;
  }

  const targetParagraph = paragraphs[targetIndex]!;
  const targetOffsetRaw = positionToParagraphOffset(
    targetParagraph,
    targetPosition,
  );
  const adjustedTargetOffset =
    targetIndex === sourceIndex && targetOffsetRaw > sourceOffset
      ? targetOffsetRaw - 1
      : targetOffsetRaw;

  if (targetIndex === sourceIndex && adjustedTargetOffset === sourceOffset) {
    return state;
  }

  const removeObjectFromParagraph = (
    paragraph: EditorParagraphNode,
  ): EditorParagraphNode =>
    buildParagraphFromRuns(paragraph, [
      ...sliceRuns(paragraph, 0, sourceOffset),
      ...sliceRuns(paragraph, sourceOffset + 1, getParagraphLength(paragraph)),
    ]);

  const insertObjectIntoParagraph = (
    paragraph: EditorParagraphNode,
    offset: number,
  ): EditorParagraphNode =>
    insertRunsAtOffset(
      paragraph,
      Math.max(0, Math.min(offset, getParagraphLength(paragraph))),
      [
        createEditorStyledRun(
          "\uFFFC",
          getStyleAtOffset(paragraph, offset),
          kind === "image" ? (payload as EditorImageRunData) : undefined,
          kind === "textBox"
            ? { ...(payload as EditorTextBoxData) }
            : undefined,
        ),
      ],
    );

  const nextParagraphs = paragraphs.map(
    (paragraph, index): EditorParagraphNode => {
      if (index === sourceIndex && index === targetIndex) {
        return insertObjectIntoParagraph(
          removeObjectFromParagraph(paragraph),
          adjustedTargetOffset,
        );
      }
      if (index === sourceIndex) {
        return removeObjectFromParagraph(paragraph);
      }
      if (index === targetIndex) {
        return insertObjectIntoParagraph(paragraph, adjustedTargetOffset);
      }
      return cloneParagraph(paragraph);
    },
  );

  const insertedParagraph = nextParagraphs[targetIndex]!;
  const insertedOffset = Math.max(
    0,
    Math.min(adjustedTargetOffset + 1, getParagraphLength(insertedParagraph)),
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(insertedParagraph, insertedOffset)),
  );
}

/**
 * After a move, locates the re-inserted object run in the target paragraph and
 * lets the caller patch its payload (e.g. rebase floating offsets). The inline
 * move leaves the caret immediately after the replacement character, so the
 * object sits at `caretOffset - 1`; runs are matched by offset rather than
 * identity because the move creates a new run. Falls back to the first object
 * run in the paragraph when the caret offset does not point at one.
 */
export function patchMovedObjectRun(
  moved: EditorState,
  targetPosition: EditorPosition,
  kind: ObjectRunKind,
  patchPayload: (
    payload: EditorImageRunData | EditorTextBoxData,
  ) => EditorImageRunData | EditorTextBoxData | undefined,
): EditorState {
  const paragraphs = getParagraphs(moved);
  const targetIndex = findParagraphIndex(
    paragraphs,
    targetPosition.paragraphId,
  );
  if (targetIndex < 0) return moved;
  const targetParagraph = paragraphs[targetIndex]!;

  const focusOffset =
    moved.selection.focus.paragraphId === targetParagraph.id
      ? positionToParagraphOffset(targetParagraph, moved.selection.focus)
      : 0;
  const wantedOffset = Math.max(0, focusOffset - 1);

  const patchRun = (run: EditorTextRun): EditorTextRun => {
    if (run.kind !== kind) return cloneRun(run);
    const payload = readObjectRunPayload(run, kind);
    if (!payload) return cloneRun(run);
    const patched = patchPayload(payload);
    if (!patched) return cloneRun(run);
    return {
      ...run,
      [kind]: patched,
    } as EditorTextRun;
  };

  let movedOffset = -1;
  let walk = 0;
  const nextParagraphs = paragraphs.map(
    (paragraph, index): EditorParagraphNode => {
      if (index !== targetIndex) return cloneParagraph(paragraph);
      return {
        ...cloneParagraph(paragraph),
        runs: paragraph.runs.map((run): EditorTextRun => {
          const runStart = walk;
          walk += run.text.length;
          if (
            movedOffset < 0 &&
            run.kind === kind &&
            wantedOffset >= runStart &&
            wantedOffset < runStart + run.text.length
          ) {
            movedOffset = runStart;
            return patchRun(run);
          }
          if (movedOffset < 0 && run.kind === kind) {
            movedOffset = runStart;
            return patchRun(run);
          }
          return cloneRun(run);
        }),
      };
    },
  );

  if (movedOffset < 0) return moved;
  const movedParagraph = nextParagraphs[targetIndex]!;
  return cloneStateWithParagraphs(moved, nextParagraphs, {
    anchor: paragraphOffsetToPosition(movedParagraph, movedOffset),
    focus: paragraphOffsetToPosition(movedParagraph, movedOffset + 1),
  });
}
