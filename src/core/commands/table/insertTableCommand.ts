import type {
  EditorBlockNode,
  EditorState,
  EditorTableStyle,
} from "@/core/model.js";
import {
  getActiveSectionIndex,
  getActiveZone,
  getBlockParagraphs,
  getDocumentSections,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  createEditorParagraph,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { clampPosition } from "@/core/selection.js";
import { withSelection } from "@/core/selection/rangeEditing.js";
import {
  clampTableSize,
  createTableRevisionMetadata,
} from "./tableCommandUtils.js";

export interface InsertTableOptions {
  /** Text for a cell; omitted cells stay empty. */
  cellText?: (rowIndex: number, columnIndex: number) => string;
  /** Extra table style (named style id, `tblLook` flags...). */
  tableStyle?: EditorTableStyle;
}

export function insertTableAtSelection(
  state: EditorState,
  requestedRows: number,
  requestedCols: number,
  options: InsertTableOptions = {},
): EditorState {
  const { rows, cols } = clampTableSize(requestedRows, requestedCols);
  const initialCellWidth = `${100 / Math.max(1, cols)}%`;
  const insertionRevision = state.trackChangesEnabled
    ? createTableRevisionMetadata()
    : undefined;
  const tableRows = [];
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    const cells = [];
    for (let columnIndex = 0; columnIndex < cols; columnIndex += 1) {
      cells.push({
        ...createEditorTableCell([
          createEditorParagraph(
            options.cellText?.(rowIndex, columnIndex) ?? "",
          ),
        ]),
        style: {
          width: initialCellWidth,
        },
      });
    }
    const row = createEditorTableRow(cells);
    if (insertionRevision) {
      row.style = {
        revision: { ...insertionRevision, type: "insert" },
      };
    }
    tableRows.push(row);
  }
  const table = {
    ...createEditorTable(tableRows),
    style: {
      width: "100%",
      ...(options.tableStyle ?? {}),
    },
  };

  const focus = clampPosition(state, state.selection.focus);
  const sections = getDocumentSections(state.document);
  const activeSectionIndex = getActiveSectionIndex(state);
  const zone = getActiveZone(state);

  const insertIntoBlocks = (
    blocks: EditorBlockNode[],
  ): { nextBlocks: EditorBlockNode[]; found: boolean } => {
    const blockIndex = blocks.findIndex((block): boolean => {
      if (block.id === focus.paragraphId) return true;
      if (block.type === "paragraph") return false;
      return getBlockParagraphs(block).some(
        (paragraph): boolean => paragraph.id === focus.paragraphId,
      );
    });

    if (blockIndex === -1) {
      return { nextBlocks: blocks, found: false };
    }

    return {
      nextBlocks: [
        ...blocks.slice(0, blockIndex + 1),
        table,
        ...blocks.slice(blockIndex + 1),
      ],
      found: true,
    };
  };

  const section = sections[activeSectionIndex];
  if (!section) return state;

  const nextSection = { ...section };
  let found = false;

  if (zone === "header") {
    const result = insertIntoBlocks(section.header ?? []);
    nextSection.header = result.nextBlocks;
    found = result.found;
  } else if (zone === "footer") {
    const result = insertIntoBlocks(section.footer ?? []);
    nextSection.footer = result.nextBlocks;
    found = result.found;
  } else {
    const result = insertIntoBlocks(section.blocks);
    nextSection.blocks = result.nextBlocks;
    found = result.found;
  }

  if (!found) return state;

  const nextSections = [...sections];
  nextSections[activeSectionIndex] = nextSection;

  const firstBlock = table.rows[0]!.cells[0]!.blocks[0]!;
  if (firstBlock.type !== "paragraph") return state;

  return {
    ...state,
    document: {
      ...state.document,
      sections: nextSections,
    },
    selection: withSelection(paragraphOffsetToPosition(firstBlock, 0)),
  };
}
