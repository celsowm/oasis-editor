import type {
  EditorBlockNode,
  EditorBuildingBlock,
  EditorDocument,
  EditorParagraphNode,
  EditorState,
  EditorTableCellNode,
  EditorTableNode,
  EditorTableRowNode,
  EditorTextRun,
} from "@/core/model.js";
import {
  getActiveSectionIndex,
  getActiveZone,
  getDocumentSections,
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  createEditorNodeId,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import { isSelectionCollapsed, normalizeSelection } from "@/core/selection.js";
import { deleteSelectionRange } from "@/core/selection/rangeEditing.js";
import { sliceRuns } from "@/core/document/paragraphRuns.js";
import { withSelection } from "@/core/selection/rangeEditing.js";

export interface SaveBuildingBlockOptions {
  name: string;
  gallery?: string;
  category?: string;
  description?: string;
}

function cloneRunFresh(run: EditorTextRun): EditorTextRun {
  const next = { ...run, id: createEditorNodeId("run") } as EditorTextRun;
  if (next.kind === "textBox") {
    next.textBox = {
      ...next.textBox,
      blocks: next.textBox.blocks.map(cloneBlockFresh),
    };
  }
  return next;
}

function cloneCellFresh(cell: EditorTableCellNode): EditorTableCellNode {
  return {
    ...cell,
    id: createEditorNodeId("table-cell"),
    blocks: cell.blocks.map(cloneBlockFresh),
  };
}

function cloneRowFresh(row: EditorTableRowNode): EditorTableRowNode {
  return {
    ...row,
    id: createEditorNodeId("table-row"),
    cells: row.cells.map(cloneCellFresh),
  };
}

function cloneTableFresh(table: EditorTableNode): EditorTableNode {
  return {
    ...table,
    id: createEditorNodeId("table"),
    rows: table.rows.map(cloneRowFresh),
  };
}

function cloneBlockFresh(block: EditorBlockNode): EditorBlockNode {
  if (block.type === "paragraph") {
    return {
      ...block,
      id: createEditorNodeId("paragraph"),
      runs: block.runs.map(cloneRunFresh),
    };
  }
  return cloneTableFresh(block);
}

export function listBuildingBlocks(
  document: EditorDocument,
  gallery?: string,
): EditorBuildingBlock[] {
  return (document.glossary ?? []).filter(
    (entry) => !gallery || entry.gallery === gallery,
  );
}

export function findBuildingBlock(
  document: EditorDocument,
  nameOrId: string,
): EditorBuildingBlock | undefined {
  const entries = document.glossary ?? [];
  return (
    entries.find((entry) => entry.id === nameOrId) ??
    entries.find((entry) => entry.name === nameOrId) ??
    entries.find((entry) => entry.name.toLowerCase() === nameOrId.toLowerCase())
  );
}

function findFocusTopLevelParagraph(
  blocks: EditorBlockNode[],
  paragraphId: string,
): number {
  return blocks.findIndex(
    (block) => block.type === "paragraph" && block.id === paragraphId,
  );
}

function firstParagraphInBlocks(
  blocks: EditorBlockNode[],
): EditorParagraphNode | undefined {
  for (const block of blocks) {
    if (block.type === "paragraph") return block;
    for (const row of block.rows) {
      for (const cell of row.cells) {
        const nested = firstParagraphInBlocks(cell.blocks);
        if (nested) return nested;
      }
    }
  }
  return undefined;
}

function lastParagraphInBlocks(
  blocks: EditorBlockNode[],
): EditorParagraphNode | undefined {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]!;
    if (block.type === "paragraph") return block;
    for (let rowIndex = block.rows.length - 1; rowIndex >= 0; rowIndex -= 1) {
      const row = block.rows[rowIndex]!;
      for (
        let cellIndex = row.cells.length - 1;
        cellIndex >= 0;
        cellIndex -= 1
      ) {
        const nested = lastParagraphInBlocks(row.cells[cellIndex]!.blocks);
        if (nested) return nested;
      }
    }
  }
  return undefined;
}

export function insertBuildingBlock(
  state: EditorState,
  nameOrId: string,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const entry = findBuildingBlock(state.document, nameOrId);
  if (!entry || entry.blocks.length === 0) return state;
  const zone = getActiveZone(state);
  if (zone !== "main" && zone !== "header" && zone !== "footer") return state;
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state)
    return state;
  const focus = collapsedState.selection.focus;
  const sections = getDocumentSections(collapsedState.document);
  const sectionIndex = getActiveSectionIndex(collapsedState);
  const section = sections[sectionIndex];
  if (!section) return state;
  const storyKey =
    zone === "header" ? "header" : zone === "footer" ? "footer" : "blocks";
  const story = section[storyKey] ?? [];
  const focusIndex = findFocusTopLevelParagraph(story, focus.paragraphId);
  if (focusIndex < 0) return state;
  const paragraph = story[focusIndex] as EditorParagraphNode;
  const offset = Math.max(
    0,
    Math.min(focus.offset, getParagraphLength(paragraph)),
  );
  const inserted = entry.blocks.map(cloneBlockFresh);
  let nextStory: EditorBlockNode[];
  let selectionParagraph: EditorParagraphNode | undefined;
  if (getParagraphLength(paragraph) === 0) {
    nextStory = [
      ...story.slice(0, focusIndex),
      ...inserted,
      ...story.slice(focusIndex + 1),
    ];
    selectionParagraph = lastParagraphInBlocks(inserted);
  } else {
    const beforeRuns = sliceRuns(paragraph, 0, offset);
    const afterRuns = sliceRuns(
      paragraph,
      offset,
      getParagraphLength(paragraph),
    );
    const beforeParagraph: EditorParagraphNode | undefined =
      beforeRuns.length > 0
        ? {
            ...paragraph,
            id: createEditorNodeId("paragraph"),
            runs: beforeRuns.map(cloneRunFresh),
          }
        : undefined;
    const afterParagraph: EditorParagraphNode | undefined =
      afterRuns.length > 0
        ? {
            ...paragraph,
            id: createEditorNodeId("paragraph"),
            runs: afterRuns.map(cloneRunFresh),
          }
        : undefined;
    const replacement: EditorBlockNode[] = [
      ...(beforeParagraph ? [beforeParagraph] : []),
      ...inserted,
      ...(afterParagraph ? [afterParagraph] : []),
    ];
    nextStory = [
      ...story.slice(0, focusIndex),
      ...replacement,
      ...story.slice(focusIndex + 1),
    ];
    selectionParagraph =
      lastParagraphInBlocks(inserted) ?? beforeParagraph ?? afterParagraph;
  }
  const nextSections = [...sections];
  nextSections[sectionIndex] = { ...section, [storyKey]: nextStory };
  const firstParagraph = firstParagraphInBlocks(inserted);
  const targetParagraph = selectionParagraph ?? firstParagraph;
  const nextSelection = targetParagraph
    ? withSelection(
        paragraphOffsetToPosition(
          targetParagraph,
          getParagraphLength(targetParagraph),
        ),
      )
    : collapsedState.selection;
  const proposed: EditorState = {
    ...collapsedState,
    document: { ...collapsedState.document, sections: nextSections },
    selection: nextSelection,
  };
  return applyCoreContentControlEdit(collapsedState, proposed);
}

function selectionBlocks(state: EditorState): EditorBlockNode[] {
  const paragraphs = getParagraphs(state);
  if (paragraphs.length === 0) return [];
  const normalized = normalizeSelection(state, paragraphs);
  const result: EditorBlockNode[] = [];
  for (
    let index = normalized.startIndex;
    index <= normalized.endIndex;
    index += 1
  ) {
    const paragraph = paragraphs[index];
    if (!paragraph) continue;
    const start =
      index === normalized.startIndex ? normalized.startParagraphOffset : 0;
    const end =
      index === normalized.endIndex
        ? normalized.endParagraphOffset
        : getParagraphLength(paragraph);
    const runs = sliceRuns(paragraph, start, end).filter(
      (run): boolean => run.text.length > 0,
    );
    if (runs.length === 0) continue;
    const next = createEditorParagraphFromRuns(
      runs.map((run) => ({
        text: run.text,
        ...(run.styles ? { styles: { ...run.styles } } : {}),
      })),
    );
    if (paragraph.style) next.style = { ...paragraph.style };
    if (paragraph.list) next.list = { ...paragraph.list };
    result.push(next);
  }
  return result;
}

function createBuildingBlockGuid(): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-4000-8000-${Math.random().toString(16).slice(2, 14)}`;
  return `{${uuid.toUpperCase()}}`;
}

export function saveBuildingBlock(
  state: EditorState,
  options: SaveBuildingBlockOptions,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const name = options.name?.trim();
  if (
    !name ||
    name.length > 256 ||
    [...name].some((char) => char.charCodeAt(0) < 32)
  )
    return state;
  const blocks = selectionBlocks(state);
  if (blocks.length === 0) return state;
  const entry: EditorBuildingBlock = {
    id: `buildingBlock:${globalThis.crypto.randomUUID()}`,
    name,
    gallery: options.gallery?.trim() || "docParts",
    category: options.category?.trim() || "General",
    ...(options.description !== undefined
      ? { description: options.description }
      : {}),
    guid: createBuildingBlockGuid(),
    types: ["normal"],
    behaviors: ["content"],
    blocks,
  };
  const existing = state.document.glossary ?? [];
  return {
    ...state,
    document: {
      ...state.document,
      glossary: [...existing, entry],
    },
  };
}

export function deleteBuildingBlock(
  state: EditorState,
  nameOrId: string,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const entry = findBuildingBlock(state.document, nameOrId);
  if (!entry) return state;
  return {
    ...state,
    document: {
      ...state.document,
      glossary: (state.document.glossary ?? []).filter(
        (candidate) => candidate.id !== entry.id,
      ),
    },
  };
}
