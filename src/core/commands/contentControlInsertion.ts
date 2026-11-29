/**
 * Authoring support for OX-012: insert a typed inline content control at the
 * caret. Imported controls already carry wrappers; this command creates new
 * ones with a stable groupId and lets the transaction layer reject edits inside
 * locked controls. Repeating sections are block-level and intentionally not
 * produced here.
 */
import type {
  EditorSdtBlockWrapper,
  EditorSdtPr,
  EditorSdtSubtype,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import { cloneParagraphs } from "@/core/document/clone.js";
import {
  buildParagraphFromRuns,
  getStyleAtOffset,
  sliceRuns,
} from "@/core/document/paragraphRuns.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";
import { createEditorNodeId } from "@/core/editorState.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";

export type InlineContentControlKind =
  | "text"
  | "richText"
  | "picture"
  | "group"
  | "equation"
  | "citation"
  | "bibliography"
  | "comboBox"
  | "dropDownList"
  | "date"
  | "checkbox";

export interface InsertContentControlOptions {
  kind?: InlineContentControlKind;
  text?: string;
  alias?: string;
  tag?: string;
  listItems?: string[];
  checked?: boolean;
}

const PLACEHOLDERS: Record<InlineContentControlKind, string> = {
  text: "Type here",
  richText: "Type here",
  picture: "￼",
  group: "Group",
  equation: "￼",
  citation: "Citation",
  bibliography: "Bibliography",
  comboBox: "Select",
  dropDownList: "Select",
  date: "mm/dd/yyyy",
  checkbox: "☐",
};

function buildSubtype(options: InsertContentControlOptions): EditorSdtSubtype {
  switch (options.kind ?? "text") {
    case "richText":
    case "picture":
    case "group":
    case "equation":
    case "citation":
    case "bibliography":
      return { kind: options.kind ?? "text" } as EditorSdtSubtype;
    case "comboBox":
    case "dropDownList":
      return {
        kind: options.kind,
        listItems: (options.listItems ?? []).map((displayText) => ({
          value: displayText,
          displayText,
        })),
      } as EditorSdtSubtype;
    case "date":
      return { kind: "date" };
    case "checkbox":
      return { kind: "checkbox", checked: options.checked ?? false };
    case "text":
      return { kind: "text" };
  }
}

function buildControlRun(
  options: InsertContentControlOptions,
  style: EditorTextRun["styles"],
): EditorTextRun {
  const kind = options.kind ?? "text";
  const sdtPr: EditorSdtPr = {
    subtype: buildSubtype(options),
    ...(options.alias ? { alias: options.alias } : {}),
    ...(options.tag ? { tag: options.tag } : {}),
    showingPlcHdr: true,
  };
  const wrapper: EditorSdtBlockWrapper = {
    groupId: createEditorNodeId("sdt"),
    sdtPr,
  };
  return {
    id: createEditorNodeId("run"),
    kind: "text",
    text: options.text ?? PLACEHOLDERS[kind],
    ...(style ? { styles: { ...style } } : {}),
    sdtWrappers: [wrapper],
  };
}

function insertContentControlImpl(
  state: EditorState,
  options: InsertContentControlOptions,
): EditorState {
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  const style = getStyleAtOffset(paragraph, offset);
  const control = buildControlRun(options, style);
  const nextParagraph = buildParagraphFromRuns(paragraph, [
    ...sliceRuns(paragraph, 0, offset),
    control,
    ...sliceRuns(paragraph, offset, getParagraphLength(paragraph)),
  ]);
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = [
    ...cloneParagraphs(paragraphs.slice(0, index)),
    nextParagraph,
    ...cloneParagraphs(paragraphs.slice(index + 1)),
  ];
  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(
      paragraphOffsetToPosition(nextParagraph, offset + control.text.length),
    ),
  );
}

export function insertContentControl(
  state: EditorState,
  options: InsertContentControlOptions = {},
): EditorState {
  return applyCoreContentControlEdit(
    state,
    insertContentControlImpl(state, options),
  );
}
