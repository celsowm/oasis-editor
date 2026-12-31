import type {
  EditorParagraphNode,
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import { getBlockParagraphs } from "@/core/model.js";
import {
  formatDecimalText,
  normalizeRegionalSymbol,
} from "@/core/format/regionalFormat.js";
import {
  buildTableCellLayout,
  type TableCellLayoutEntry,
} from "@/core/tableLayout.js";

export type TableFormulaDirection = "ABOVE" | "BELOW" | "LEFT" | "RIGHT";

function columnLetters(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

/** Flattens a cell's paragraphs into their concatenated text. */
export function tableCellText(cell: EditorTableCellNode | undefined): string {
  if (!cell) return "";
  return cell.blocks
    .flatMap((block): EditorParagraphNode[] =>
      block.type === "paragraph" ? [block] : getBlockParagraphs(block),
    )
    .map((paragraph) => paragraph.runs.map((run) => run.text).join(""))
    .join("\n");
}

/** Parse a leading decimal number from text, or null when none is present. */
export function leadingNumber(
  text: string,
  decimalSymbol?: string,
): number | null {
  const symbol = normalizeRegionalSymbol(decimalSymbol);
  const decimal =
    symbol === undefined
      ? "[.,]"
      : symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`\\d+(?:${decimal}\\d+)?`).exec(text);
  if (!match) return null;
  const normalized =
    symbol && symbol !== "."
      ? match[0]!.split(symbol).join(".")
      : match[0]!.replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Map every table cell to its Word-style A1 reference and text. */
export function buildTableCellValues(
  table: EditorTableNode,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const entry of buildTableCellLayout(table)) {
    values[
      `${columnLetters(entry.visualColumnIndex)}${entry.visualRowIndex + 1}`
    ] = tableCellText(entry.cell);
  }
  return values;
}

function axisOverlaps(
  a: TableCellLayoutEntry,
  b: TableCellLayoutEntry,
  direction: TableFormulaDirection,
): boolean {
  if (direction === "LEFT" || direction === "RIGHT") {
    const aRowEnd = a.visualRowIndex + a.rowSpan;
    const bRowEnd = b.visualRowIndex + b.rowSpan;
    return a.visualRowIndex < bRowEnd && b.visualRowIndex < aRowEnd;
  }
  const aColEnd = a.visualColumnIndex + a.colSpan;
  const bColEnd = b.visualColumnIndex + b.colSpan;
  return a.visualColumnIndex < bColEnd && b.visualColumnIndex < aColEnd;
}

function directionMatches(
  active: TableCellLayoutEntry,
  other: TableCellLayoutEntry,
  direction: TableFormulaDirection,
): boolean {
  switch (direction) {
    case "ABOVE":
      return other.visualRowIndex + other.rowSpan <= active.visualRowIndex;
    case "BELOW":
      return other.visualRowIndex >= active.visualRowIndex + active.rowSpan;
    case "LEFT":
      return (
        other.visualColumnIndex + other.colSpan <= active.visualColumnIndex
      );
    case "RIGHT":
      return (
        other.visualColumnIndex >= active.visualColumnIndex + active.colSpan
      );
  }
}

/** Collects numeric values in `direction` from the active table cell. */
export function collectDirectionNumbers(
  table: EditorTableNode,
  direction: TableFormulaDirection,
  active: { rowIndex: number; cellIndex: number },
  decimalSymbol?: string,
): number[] {
  const entries = buildTableCellLayout(table);
  const activeEntry = entries.find(
    (entry): boolean =>
      entry.rowIndex === active.rowIndex &&
      entry.cellIndex === active.cellIndex,
  );
  if (!activeEntry) return [];
  const numbers: number[] = [];
  for (const entry of entries) {
    if (
      entry.rowIndex === active.rowIndex &&
      entry.cellIndex === active.cellIndex
    ) {
      continue;
    }
    if (!axisOverlaps(activeEntry, entry, direction)) continue;
    if (!directionMatches(activeEntry, entry, direction)) continue;
    const value = leadingNumber(tableCellText(entry.cell), decimalSymbol);
    if (value !== null) numbers.push(value);
  }
  return numbers;
}

export function formatTableFormulaNumber(
  result: number,
  decimalSymbol?: string,
): string {
  if (Number.isInteger(result) || !Number.isFinite(result)) {
    return String(result);
  }
  const rounded = Math.round(result * 1_000_000) / 1_000_000;
  return formatDecimalText(rounded, decimalSymbol);
}
