import type {
  EditorParagraphNode,
  EditorState,
  EditorTableNode,
} from "@/core/model.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import { withSelection } from "@/core/selection/rangeEditing.js";

export type TableEraserSide = "left" | "right" | "top" | "bottom";

export interface TableCellRef {
  rowIndex: number;
  cellIndex: number;
}

/** The two cells on either side of an internal border (first = left/top). */
export interface TableEraserPair {
  first: TableCellRef;
  second: TableCellRef;
}

/**
 * Finds the neighbour across `side` of a cell for Word's Eraser. Returns null
 * for the table's outer border, for spanning layouts where the neighbour is not
 * a single aligned cell, and for unknown cells — the eraser then does nothing.
 */
export function resolveEraserPair(
  table: EditorTableNode,
  target: TableCellRef,
  side: TableEraserSide,
): TableEraserPair | null {
  const layout = buildTableCellLayout(table);
  const entry = layout.find(
    (candidate): boolean =>
      candidate.rowIndex === target.rowIndex &&
      candidate.cellIndex === target.cellIndex,
  );
  if (!entry) return null;

  const horizontal = side === "left" || side === "right";
  const neighbour = layout.find((candidate): boolean => {
    if (horizontal) {
      if (candidate.visualRowIndex !== entry.visualRowIndex) return false;
      return side === "right"
        ? candidate.visualColumnIndex ===
            entry.visualColumnIndex + entry.colSpan
        : candidate.visualColumnIndex + candidate.colSpan ===
            entry.visualColumnIndex;
    }
    if (candidate.visualColumnIndex !== entry.visualColumnIndex) return false;
    return side === "bottom"
      ? candidate.visualRowIndex === entry.visualRowIndex + entry.rowSpan
      : candidate.visualRowIndex + candidate.rowSpan === entry.visualRowIndex;
  });
  if (!neighbour) return null;
  // Only equal-extent neighbours merge into a rectangle.
  if (horizontal && neighbour.rowSpan !== entry.rowSpan) return null;
  if (!horizontal && neighbour.colSpan !== entry.colSpan) return null;

  const self: TableCellRef = {
    rowIndex: entry.rowIndex,
    cellIndex: entry.cellIndex,
  };
  const other: TableCellRef = {
    rowIndex: neighbour.rowIndex,
    cellIndex: neighbour.cellIndex,
  };
  return side === "right" || side === "bottom"
    ? { first: self, second: other }
    : { first: other, second: self };
}

/**
 * Selects the two cells of an eraser pair (anchor in the first, focus in the
 * second) so the regular merge command can merge them as one undoable step.
 */
export function selectEraserPair(
  state: EditorState,
  table: EditorTableNode,
  pair: TableEraserPair,
): EditorState {
  const paragraphOf = (ref: TableCellRef): EditorParagraphNode | null => {
    const block = table.rows[ref.rowIndex]?.cells[ref.cellIndex]?.blocks.find(
      (candidate) => candidate.type === "paragraph",
    );
    return block?.type === "paragraph" ? block : null;
  };
  const first = paragraphOf(pair.first);
  const second = paragraphOf(pair.second);
  if (!first || !second) return state;
  return {
    ...state,
    selection: {
      ...withSelection(paragraphOffsetToPosition(first, 0)),
      focus: paragraphOffsetToPosition(second, 0),
    },
  };
}
