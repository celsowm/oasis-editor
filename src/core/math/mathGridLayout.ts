import type { EditorMathNode } from "@/core/model.js";
import type { MathConstants } from "./mathConstants.js";
import {
  type LayoutChildren,
  type MathLayoutBox,
  type MathLayoutOp,
  type MathLayoutOptions,
  box,
  glyph,
  place,
} from "./mathLayoutBox.js";
import { advance } from "./mathFontMetrics.js";

function measureColumns(cells: MathLayoutBox[][], columns: number): number[] {
  return Array.from({ length: columns }, (_, column) =>
    Math.max(0, ...cells.map((row) => row[column]?.width ?? 0)),
  );
}

function measureRows(cells: MathLayoutBox[][], fontSize: number): number[] {
  return cells.map((row) =>
    Math.max(fontSize, ...row.map((cell) => cell.height)),
  );
}

/** Shared grid geometry for matrices and equation arrays. */
export function stackedGridLayout(
  layoutChildren: LayoutChildren,
  rows: readonly (readonly (readonly EditorMathNode[])[])[],
  options: MathLayoutOptions,
  columnGap: number,
  rowGap: number,
  alignment: "left" | "center" | "right",
  columnAlignments?: readonly ("left" | "center" | "right")[],
  baseAlignment?: "top" | "center" | "bottom",
): MathLayoutBox {
  const cells = rows.map((row) =>
    row.map((cell) => layoutChildren(cell, options)),
  );
  const columns = Math.max(1, ...cells.map((row) => row.length));
  const columnWidths = measureColumns(cells, columns);
  const rowHeights = measureRows(cells, options.fontSize);
  const width =
    columnWidths.reduce((sum, value) => sum + value, 0) +
    columnGap * (columns - 1);
  const height =
    rowHeights.reduce((sum, value) => sum + value, 0) +
    rowGap * Math.max(0, rows.length - 1);
  const ascent =
    baseAlignment === "top"
      ? height
      : baseAlignment === "bottom"
        ? height * 0.2
        : height / 2;
  const ops: MathLayoutOp[] = [];
  let rowTop = 0;
  cells.forEach((row, rowIndex) => {
    let columnLeft = 0;
    row.forEach((cell, columnIndex) => {
      const cellWidth = columnWidths[columnIndex] ?? 0;
      const cellAlignment = columnAlignments?.[columnIndex] ?? alignment;
      const x =
        cellAlignment === "right"
          ? columnLeft + cellWidth - cell.width
          : cellAlignment === "left"
            ? columnLeft
            : columnLeft + (cellWidth - cell.width) / 2;
      const baseline =
        rowTop -
        ascent +
        (rowHeights[rowIndex]! - cell.height) / 2 +
        cell.ascent;
      ops.push(...place(cell, x, baseline));
      columnLeft += cellWidth + columnGap;
    });
    rowTop += rowHeights[rowIndex]! + rowGap;
  });
  return box(width, height, ascent, ops);
}

export function equationArrayLayout(
  layoutChildren: LayoutChildren,
  node: Extract<EditorMathNode, { kind: "equationArray" }>,
  options: MathLayoutOptions,
  constants: MathConstants,
): MathLayoutBox {
  const fontSize = options.fontSize;
  const segments = node.rows.map((row, rowIndex): EditorMathNode[][] => {
    const starts = node.columnStarts?.[rowIndex] ?? [];
    if (starts.length === 0) return [row];
    const result: EditorMathNode[][] = [];
    let from = 0;
    for (const start of [...starts, row.length].sort((a, b) => a - b)) {
      if (start < from) continue;
      result.push(row.slice(from, start));
      from = start;
    }
    return result;
  });
  const cells = segments.map((row) =>
    row.map((segment) => layoutChildren(segment, options)),
  );
  const multiColumn = cells.filter((row) => row.length > 1);
  const columns = Math.max(0, ...multiColumn.map((row) => row.length));
  const columnGap = node.columnGap ?? fontSize * constants.columnGap;
  const columnWidths = measureColumns(multiColumn, columns);
  const gridWidth =
    columnWidths.reduce((sum, value) => sum + value, 0) +
    columnGap * Math.max(0, columns - 1);
  const numberFontSize = fontSize * constants.scriptScale;
  const numberText = node.equationNumber ?? "(1)";
  const numberWidth = node.numbered
    ? advance(numberText, { ...options, fontSize: numberFontSize })
    : 0;
  const width = gridWidth + (node.numbered ? numberWidth + fontSize : 0);
  const rowHeights = measureRows(cells, fontSize);
  const rowGap = Math.min(
    node.maxDistance ?? Number.POSITIVE_INFINITY,
    Math.max(
      node.minDistance ?? fontSize * constants.stackGap,
      fontSize * constants.stackGap,
    ),
  );
  const height =
    rowHeights.reduce((sum, value) => sum + value, 0) +
    rowGap * Math.max(0, cells.length - 1);
  const ascent =
    node.baseJustification === "top"
      ? height
      : node.baseJustification === "bottom"
        ? height * 0.2
        : height / 2;
  const ops: MathLayoutOp[] = [];
  let rowTop = 0;
  cells.forEach((row, rowIndex) => {
    if (row.length === 1) {
      const cell = row[0]!;
      ops.push(
        ...place(
          cell,
          (width - numberWidth - cell.width) / 2,
          rowTop - ascent + cell.ascent,
        ),
      );
    } else {
      let columnLeft = 0;
      row.forEach((cell, columnIndex) => {
        const columnWidth = columnWidths[columnIndex] ?? 0;
        const alignment = node.columnJustification?.[columnIndex] ?? "left";
        const x =
          alignment === "right"
            ? columnLeft + columnWidth - cell.width
            : alignment === "center"
              ? columnLeft + (columnWidth - cell.width) / 2
              : columnLeft;
        ops.push(
          ...place(
            cell,
            x,
            rowTop -
              ascent +
              (rowHeights[rowIndex]! - cell.height) / 2 +
              cell.ascent,
          ),
        );
        columnLeft += columnWidth + columnGap;
      });
    }
    rowTop += rowHeights[rowIndex]! + rowGap;
  });
  if (node.numbered) {
    const numberBox = box(numberWidth, numberFontSize, numberFontSize * 0.8, [
      glyph(numberText, 0, 0, numberFontSize),
    ]);
    ops.push(...place(numberBox, gridWidth + fontSize, -numberFontSize * 0.35));
  }
  return box(width, height, ascent, ops);
}
