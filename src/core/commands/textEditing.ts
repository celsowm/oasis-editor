import {
  replaceInlineContentControlText,
  isMultilinePlainControlSelection,
} from "@/core/document/inlineContentControlEdit.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import {
  fieldSelectionProtected,
  fieldParagraphSplitProtected,
  fieldInsertionProtected,
  hasFieldMarkers,
  fieldRangeProtected,
} from "@/core/document/fieldMutation.js";
import { splitForFieldAdjacentInsertion } from "@/core/document/paragraphRunEdit.js";
import type {
  EditorParagraphNode,
  EditorPosition,
  EditorState,
  EditorTextRun,
  EditorTextStyle,
  EditorMathExpression,
} from "@/core/model.js";
import { MATH_OBJECT_REPLACEMENT } from "@/core/model.js";
import { COLUMN_BREAK_MARKER } from "@/core/units.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
  paragraphOffsetToFieldPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import { isSelectionCollapsed, normalizeSelection } from "@/core/selection.js";
import {
  getStyleAtOffset,
  insertRunsAtOffset,
  sliceRuns,
  buildParagraphFromRuns,
  createParagraphFromRuns,
  createParagraphFromRunsLike,
} from "@/core/document/paragraphRuns.js";
import { cloneRun, cloneParagraph } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";

interface SelectionFragment {
  paragraphTemplate: EditorParagraphNode;
  runs: EditorTextRun[];
}

function cloneFragmentRuns(runs: EditorTextRun[]): EditorTextRun[] {
  return runs.map(cloneRun);
}

function getRunsLength(runs: EditorTextRun[]): number {
  return runs.reduce((total, run): number => total + run.text.length, 0);
}

function collectSelectionFragments(state: EditorState): SelectionFragment[] {
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) {
    return [];
  }
  const paragraphs = getParagraphs(state);
  const fragments: SelectionFragment[] = [];
  for (
    let index = normalized.startIndex;
    index <= normalized.endIndex;
    index += 1
  ) {
    const paragraph = paragraphs[index]!;
    const startOffset =
      index === normalized.startIndex ? normalized.startParagraphOffset : 0;
    const endOffset =
      index === normalized.endIndex
        ? normalized.endParagraphOffset
        : getParagraphLength(paragraph);
    const runs = sliceRuns(paragraph, startOffset, endOffset);
    fragments.push({
      paragraphTemplate: cloneParagraph(paragraph),
      runs,
    });
  }
  return fragments;
}

function insertFragmentsAtPosition(
  state: EditorState,
  targetPosition: EditorPosition,
  fragments: SelectionFragment[],
): EditorState {
  if (fragments.length === 0) {
    return state;
  }
  const paragraphs = getParagraphs(state);
  const targetIndex = paragraphs.findIndex(
    (paragraph): boolean => paragraph.id === targetPosition.paragraphId,
  );
  if (targetIndex === -1) {
    return state;
  }
  const targetParagraph = paragraphs[targetIndex]!;
  const targetOffset = positionToParagraphOffset(
    targetParagraph,
    targetPosition,
  );
  const firstRuns = cloneFragmentRuns(fragments[0]!.runs);

  if (fragments.length === 1) {
    const nextTarget = insertRunsAtOffset(
      targetParagraph,
      targetOffset,
      firstRuns,
    );
    const nextParagraphs = paragraphs.map(
      (candidate, index): EditorParagraphNode =>
        index === targetIndex ? nextTarget : candidate,
    );
    const insertedLength = getRunsLength(firstRuns);
    const anchor = paragraphOffsetToPosition(nextTarget, targetOffset);
    const focus = paragraphOffsetToPosition(
      nextTarget,
      targetOffset + insertedLength,
    );
    return cloneStateWithParagraphs(state, nextParagraphs, {
      anchor,
      focus,
    });
  }

  const beforeRuns = sliceRuns(targetParagraph, 0, targetOffset);
  const afterRuns = sliceRuns(
    targetParagraph,
    targetOffset,
    getParagraphLength(targetParagraph),
  );
  const lastFragment = fragments[fragments.length - 1]!;
  const middleFragments = fragments.slice(1, -1);

  const firstInserted = buildParagraphFromRuns(
    cloneParagraph(fragments[0]!.paragraphTemplate),
    [...beforeRuns, ...firstRuns],
    getStyleAtOffset(targetParagraph, targetOffset),
  );
  const insertedMiddle = middleFragments.map((fragment): EditorParagraphNode =>
    buildParagraphFromRuns(
      cloneParagraph(fragment.paragraphTemplate),
      cloneFragmentRuns(fragment.runs),
    ),
  );
  const lastInserted = buildParagraphFromRuns(
    cloneParagraph(lastFragment.paragraphTemplate),
    [...cloneFragmentRuns(lastFragment.runs), ...afterRuns],
    getStyleAtOffset(targetParagraph, targetOffset),
  );

  const nextParagraphs = [
    ...paragraphs.slice(0, targetIndex),
    firstInserted,
    ...insertedMiddle,
    lastInserted,
    ...paragraphs.slice(targetIndex + 1),
  ];
  const anchor = paragraphOffsetToPosition(
    firstInserted,
    getRunsLength(beforeRuns),
  );
  const focus = paragraphOffsetToPosition(
    lastInserted,
    getRunsLength(lastFragment.runs),
  );
  return cloneStateWithParagraphs(state, nextParagraphs, { anchor, focus });
}

function isTargetInsideSelection(
  state: EditorState,
  targetPosition: EditorPosition,
): boolean {
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) {
    return false;
  }
  const paragraphs = getParagraphs(state);
  const targetIndex = paragraphs.findIndex(
    (paragraph): boolean => paragraph.id === targetPosition.paragraphId,
  );
  if (targetIndex === -1) {
    return false;
  }
  if (
    targetIndex < normalized.startIndex ||
    targetIndex > normalized.endIndex
  ) {
    return false;
  }
  const paragraph = paragraphs[targetIndex]!;
  const targetOffset = positionToParagraphOffset(paragraph, targetPosition);
  if (
    targetIndex === normalized.startIndex &&
    targetOffset < normalized.startParagraphOffset
  ) {
    return false;
  }
  if (
    targetIndex === normalized.endIndex &&
    targetOffset > normalized.endParagraphOffset
  ) {
    return false;
  }
  return true;
}

function mapTargetAfterDelete(
  state: EditorState,
  targetPosition: EditorPosition,
): EditorPosition {
  const normalized = normalizeSelection(state);
  const paragraphs = getParagraphs(state);
  const targetIndex = paragraphs.findIndex(
    (paragraph): boolean => paragraph.id === targetPosition.paragraphId,
  );
  if (targetIndex === -1) {
    return targetPosition;
  }
  const targetParagraph = paragraphs[targetIndex]!;
  const targetOffset = positionToParagraphOffset(
    targetParagraph,
    targetPosition,
  );

  if (normalized.startIndex === normalized.endIndex) {
    if (
      targetIndex !== normalized.startIndex ||
      targetOffset <= normalized.endParagraphOffset
    ) {
      return targetPosition;
    }
    const startParagraph = paragraphs[normalized.startIndex]!;
    return paragraphOffsetToPosition(
      startParagraph,
      targetOffset -
        (normalized.endParagraphOffset - normalized.startParagraphOffset),
    );
  }
  return targetPosition;
}

export function moveOrCopySelectionToPosition(
  state: EditorState,
  targetPosition: EditorPosition,
  options: { copy?: boolean } = {},
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed) {
    return state;
  }
  if (isTargetInsideSelection(state, targetPosition)) {
    return state;
  }
  if (fieldSelectionProtected(state)) return state;
  const targetParagraph = getParagraphs(state).find(
    (p) => p.id === targetPosition.paragraphId,
  );
  if (
    targetParagraph &&
    (hasFieldMarkers(targetParagraph) ||
      fieldRangeProtected(
        targetParagraph,
        positionToParagraphOffset(targetParagraph, targetPosition),
        positionToParagraphOffset(targetParagraph, targetPosition),
      ))
  )
    return state;
  const fragments = collectSelectionFragments(state);
  if (fragments.length === 0) {
    return state;
  }

  const selectedRuns = fragments.flatMap((fragment) => fragment.runs);
  if (selectedRuns.some((run) => run.kind === "opaque")) {
    // Same-story, untracked single-object move only. The existing paragraph
    // stream cannot authorize a cross-story relationship remap or duplicate.
    if (
      options.copy ||
      state.trackChangesEnabled ||
      selectedRuns.length !== 1 ||
      selectedRuns[0]!.kind !== "opaque" ||
      selectedRuns[0]!.revision ||
      selectedRuns[0]!.sdtWrappers?.length ||
      fragments.length !== 1
    )
      return state;
    const paragraphs = getParagraphs(state);
    const targetIndex = paragraphs.findIndex(
      (p) => p.id === targetPosition.paragraphId,
    );
    if (targetIndex < 0) return state;
    const target = paragraphs[targetIndex]!;
    const originalOffset = positionToParagraphOffset(target, targetPosition);
    const removedLength =
      normalized.endParagraphOffset - normalized.startParagraphOffset;
    const targetOffset =
      targetIndex === normalized.startIndex &&
      originalOffset > normalized.endParagraphOffset
        ? originalOffset - removedLength
        : originalOffset;
    // Resolve target by stable paragraph identity plus logical offset AFTER
    // deletion. The old run IDs are invalidated by sliceRuns/normalization.
    const deleted = deleteSelectionRange(state);
    const destination = getParagraphs(deleted).find((p) => p.id === target.id);
    if (!destination) return state;
    return insertFragmentsAtPosition(
      deleted,
      paragraphOffsetToPosition(destination, targetOffset),
      fragments,
    );
  }
  if (options.copy) {
    return insertFragmentsAtPosition(state, targetPosition, fragments);
  }

  const mappedTarget = mapTargetAfterDelete(state, targetPosition);
  const deleted = deleteSelectionRange(state);
  return insertFragmentsAtPosition(deleted, mappedTarget, fragments);
}

export function insertTextAtSelection(
  state: EditorState,
  text: string,
  styleOverride?: EditorTextStyle,
): EditorState {
  return applyCoreContentControlEdit(
    state,
    insertTextAtSelectionImpl(state, text, styleOverride),
  );
}

function insertTextAtSelectionImpl(
  state: EditorState,
  text: string,
  styleOverride?: EditorTextStyle,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  if (text.length === 0) {
    return state;
  }

  // Only a collapsed ordinary insertion is newly authorized. Replacement
  // can collapse onto an ambiguous field boundary; retain its previous gate.
  if (
    isSelectionCollapsed(state.selection) && !state.trackChangesEnabled
      ? fieldInsertionProtected(state)
      : fieldSelectionProtected(state)
  )
    return state;
  const controlEdit = replaceInlineContentControlText(state, text, {
    styles: styleOverride,
  });
  if (controlEdit) return controlEdit;
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state)
    return state;
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  const styles = styleOverride
    ? { ...styleOverride }
    : getStyleAtOffset(paragraph, offset);

  const insertedRun: EditorTextRun = {
    id: `run:${Math.random().toString(36).slice(2, 9)}`,
    text,
    styles,
    kind: "text",
  };

  if (collapsedState.trackChangesEnabled) {
    insertedRun.revision = {
      id: `rev:${Math.random().toString(36).slice(2, 9)}`,
      type: "insert",
      author: "User",
      date: Date.now(),
    };
  }

  const affinity =
    !state.trackChangesEnabled && isSelectionCollapsed(state.selection)
      ? state.selection.focus.fieldBoundaryAffinity
      : undefined;
  const nextParagraph = insertRunsAtOffset(
    paragraph,
    offset,
    [insertedRun],
    affinity,
  );
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : candidate,
  );

  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(
      paragraphOffsetToFieldPosition(
        nextParagraph,
        offset + text.length,
        affinity,
      ),
    ),
  );
}

export function insertColumnBreakAtSelection(state: EditorState): EditorState {
  return insertTextAtSelection(state, COLUMN_BREAK_MARKER);
}

export function insertMathAtSelection(
  state: EditorState,
  expression: EditorMathExpression,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  if (fieldSelectionProtected(state)) return state;
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state)
    return state;
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  const styles = getStyleAtOffset(paragraph, offset);
  const insertedRun: EditorTextRun = {
    id: `run:${Math.random().toString(36).slice(2, 9)}`,
    text: MATH_OBJECT_REPLACEMENT,
    styles,
    kind: "math",
    math: expression,
  };
  const nextParagraph = insertRunsAtOffset(paragraph, offset, [insertedRun]);
  const paragraphs = getParagraphs(collapsedState).map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : candidate,
  );
  return cloneStateWithParagraphs(
    collapsedState,
    paragraphs,
    withSelection(
      paragraphOffsetToPosition(
        nextParagraph,
        offset + MATH_OBJECT_REPLACEMENT.length,
      ),
    ),
  );
}

export function updateMathRun(
  state: EditorState,
  runId: string,
  expression: EditorMathExpression,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  let changed = false;
  const paragraphs = getParagraphs(state).map(
    (paragraph): EditorParagraphNode => {
      let paragraphChanged = false;
      const runs = paragraph.runs.map((run): EditorTextRun => {
        if (run.id !== runId || run.kind !== "math") return run;
        changed = true;
        paragraphChanged = true;
        return { ...run, math: expression, text: MATH_OBJECT_REPLACEMENT };
      });
      return paragraphChanged ? { ...paragraph, runs } : paragraph;
    },
  );
  return changed
    ? cloneStateWithParagraphs(state, paragraphs, state.selection)
    : state;
}

export function insertPlainTextAtSelection(
  state: EditorState,
  text: string,
  styleOverride?: EditorTextStyle,
): EditorState {
  return applyCoreContentControlEdit(
    state,
    insertPlainTextAtSelectionImpl(state, text, styleOverride),
  );
}

function insertPlainTextAtSelectionImpl(
  state: EditorState,
  text: string,
  styleOverride?: EditorTextStyle,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  if (text.length === 0) {
    return state;
  }

  const normalizedText = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!normalizedText.includes("\n")) {
    return insertTextAtSelection(state, normalizedText, styleOverride);
  }

  if (isMultilinePlainControlSelection(state))
    return insertTextAtSelection(state, normalizedText, styleOverride);

  const controlEdit = replaceInlineContentControlText(state, undefined);
  if (controlEdit) return controlEdit;
  if (fieldParagraphSplitProtected(state)) return state;
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state)
    return state;
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  if (fieldParagraphSplitProtected(collapsedState)) return state;
  const lines = normalizedText.split("\n");
  const insertionStyles = styleOverride
    ? { ...styleOverride }
    : getStyleAtOffset(paragraph, offset);
  const { beforeRuns, afterRuns: tailRuns } = splitForFieldAdjacentInsertion(
    paragraph,
    offset,
    collapsedState.selection.focus.fieldBoundaryAffinity,
  );
  const firstParagraph = buildParagraphFromRuns(
    paragraph,
    [...beforeRuns, createEditorStyledRun(lines[0], insertionStyles)],
    insertionStyles,
  );
  const middleParagraphs = lines
    .slice(1, -1)
    .map((line): EditorParagraphNode =>
      createParagraphFromRuns([{ text: line, styles: insertionStyles }]),
    );
  const lastParagraph = buildParagraphFromRuns(
    hasFieldMarkers(paragraph)
      ? createParagraphFromRunsLike(paragraph, [])
      : createParagraphFromRuns([]),
    [
      createEditorStyledRun(lines[lines.length - 1], insertionStyles),
      ...tailRuns,
    ],
    insertionStyles,
  );
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = [
    ...paragraphs.slice(0, index),
    firstParagraph,
    ...middleParagraphs,
    lastParagraph,
    ...paragraphs.slice(index + 1),
  ];

  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(
      paragraphOffsetToFieldPosition(
        lastParagraph,
        lines[lines.length - 1].length,
        "before-markers",
      ),
    ),
  );
}
