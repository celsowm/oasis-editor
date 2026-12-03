import type { EditorState, EditorTableStyle } from "@/core/model.js";
import { insertTableAtSelection } from "./insertTableCommand.js";

export type QuickTableKind = "calendar" | "tabular" | "matrix";

export const QUICK_TABLE_KINDS: readonly QuickTableKind[] = [
  "calendar",
  "tabular",
  "matrix",
];

const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const TABULAR_ITEMS: readonly (readonly [string, number])[] = [
  ["Books", 1],
  ["Magazines", 3],
  ["Notebooks", 1],
  ["Paper pads", 1],
  ["Pens", 3],
  ["Pencils", 2],
];

interface QuickTableSpec {
  rows: number;
  cols: number;
  text: (row: number, col: number) => string;
  style: EditorTableStyle;
}

const HEADER_LOOK = {
  firstRow: true,
  lastRow: false,
  firstCol: false,
  lastCol: false,
  noHBand: false,
  noVBand: true,
};

/** Monday-first calendar grid for the month containing `today`. */
function calendarSpec(today: Date): QuickTableSpec {
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const daysInMonth = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0,
  ).getDate();
  const offset = (first.getDay() + 6) % 7;
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  return {
    rows: weeks + 1,
    cols: 7,
    text: (row, col): string => {
      if (row === 0) return WEEKDAY_INITIALS[col]!;
      const day = (row - 1) * 7 + col - offset + 1;
      return day >= 1 && day <= daysInMonth ? String(day) : "";
    },
    style: { styleId: "TableGrid", tblLook: { ...HEADER_LOOK, noHBand: true } },
  };
}

function tabularSpec(): QuickTableSpec {
  return {
    rows: TABULAR_ITEMS.length + 1,
    cols: 2,
    text: (row, col): string => {
      if (row === 0) return col === 0 ? "Item" : "Needed";
      const item = TABULAR_ITEMS[row - 1]!;
      return col === 0 ? item[0] : String(item[1]);
    },
    style: { styleId: "MediumShading1-Accent1", tblLook: HEADER_LOOK },
  };
}

function matrixSpec(): QuickTableSpec {
  return {
    rows: 4,
    cols: 4,
    text: (row, col): string => {
      if (row === 0) return col === 0 ? "" : `Column ${"ABC"[col - 1]}`;
      if (col === 0) return `Row ${row}`;
      return String((row - 1) * 3 + col);
    },
    style: {
      styleId: "MediumShading1-Accent1",
      tblLook: { ...HEADER_LOOK, firstCol: true },
    },
  };
}

/**
 * Word's Quick Tables: inserts a ready-made table (calendar for the month of
 * `today`, a two-column list, or a labelled matrix) after the caret block using
 * the regular insert-table path, so undo, track changes and caret placement
 * match Insert Table.
 */
export function insertQuickTable(
  state: EditorState,
  kind: QuickTableKind,
  today: Date = new Date(),
): EditorState {
  const spec =
    kind === "calendar"
      ? calendarSpec(today)
      : kind === "tabular"
        ? tabularSpec()
        : kind === "matrix"
          ? matrixSpec()
          : null;
  if (!spec) return state;
  return insertTableAtSelection(state, spec.rows, spec.cols, {
    cellText: spec.text,
    tableStyle: spec.style,
  });
}
