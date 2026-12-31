import {
  resolveEffectiveTableCellFormatting,
  resolveEffectiveTableStyle,
  type EditorState,
  type EditorTableNode,
  EditorTableRowStyle,
} from "@/core/model.js";
import { resolveTableColumnWidthsPx } from "@/ui/tableGeometry.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import { estimateStackedColumnWidth } from "./verticalText.js";
import {
  resolveTableLeftOffset,
  resolveBorder,
  resolveCellPadding,
} from "./table/tableCellGeometry.js";
import { prepareCells } from "./table/prepareCells.js";
import { resolveRowHeights } from "./table/resolveRowHeights.js";
import { assembleCellEntries } from "./table/assembleCellEntries.js";
import {
  buildRowColumnGeometry,
  buildTableRowOffsets,
  parseTableCellSpacingPx,
  resolveTableHeightFromRowOffsets,
  resolveTableRowCellSpacingsPx,
  resolveTableRowTableWidthPx,
  resolveTableWidthFromStylePx,
} from "@/core/tableCellSpacing.js";
import type {
  CanvasTableCellLayoutEntry,
  CanvasTableLayoutResult,
} from "./table/types.js";

// Re-export public types so existing importers keep working without path changes.
export type {
  CanvasUnsupportedReason,
  CanvasTableBorderSpec,
  CanvasTableParagraphLayoutEntry,
  CanvasTableCellLayoutEntry,
  CanvasTableLayoutResult,
} from "./table/types.js";
export { resolveCanvasTableWidth } from "./table/tableCellGeometry.js";

function borderPriority(
  border: CanvasTableCellLayoutEntry["borders"]["top"],
): number {
  if (border.type === "none" || border.width <= 0) return -1;
  return border.type === "solid" ? 3 : border.type === "dashed" ? 2 : 1;
}

function resolveSharedBorder(
  first: CanvasTableCellLayoutEntry["borders"]["top"],
  second: CanvasTableCellLayoutEntry["borders"]["top"],
): CanvasTableCellLayoutEntry["borders"]["top"] {
  const a = borderPriority(first);
  const b = borderPriority(second);
  if (a < 0) return { ...second };
  if (b < 0) return { ...first };
  if (first.width !== second.width)
    return { ...(first.width > second.width ? first : second) };
  if (a !== b) return { ...(a > b ? first : second) };
  return { ...first };
}

function resolveAdjacentCellBorders(cells: CanvasTableCellLayoutEntry[]): void {
  const tolerance = 0.75;
  for (let i = 0; i < cells.length; i += 1) {
    const first = cells[i]!;
    for (let j = i + 1; j < cells.length; j += 1) {
      const second = cells[j]!;
      const firstRight = first.left + first.width;
      const firstBottom = first.top + first.height;
      const secondRight = second.left + second.width;
      const secondBottom = second.top + second.height;
      const verticalOverlap =
        Math.min(firstBottom, secondBottom) - Math.max(first.top, second.top);
      if (
        verticalOverlap > tolerance &&
        Math.abs(firstRight - second.left) <= tolerance
      ) {
        const resolved = resolveSharedBorder(
          first.borders.right,
          second.borders.left,
        );
        first.borders.right = { ...resolved };
        second.borders.left = { ...resolved };
      } else if (
        verticalOverlap > tolerance &&
        Math.abs(secondRight - first.left) <= tolerance
      ) {
        const resolved = resolveSharedBorder(
          second.borders.right,
          first.borders.left,
        );
        second.borders.right = { ...resolved };
        first.borders.left = { ...resolved };
      }
      const horizontalOverlap =
        Math.min(firstRight, secondRight) - Math.max(first.left, second.left);
      if (
        horizontalOverlap > tolerance &&
        Math.abs(firstBottom - second.top) <= tolerance
      ) {
        const resolved = resolveSharedBorder(
          first.borders.bottom,
          second.borders.top,
        );
        first.borders.bottom = { ...resolved };
        second.borders.top = { ...resolved };
      } else if (
        horizontalOverlap > tolerance &&
        Math.abs(secondBottom - first.top) <= tolerance
      ) {
        const resolved = resolveSharedBorder(
          second.borders.bottom,
          first.borders.top,
        );
        second.borders.bottom = { ...resolved };
        first.borders.top = { ...resolved };
      }
    }
  }
}

export function buildCanvasTableLayout(options: {
  table: EditorTableNode;
  state: EditorState;
  pageIndex: number;
  originX: number;
  originY: number;
  contentWidth: number;
  estimatedHeight: number;
}): CanvasTableLayoutResult {
  const {
    table: sourceTable,
    state,
    pageIndex,
    originX,
    originY,
    contentWidth,
    estimatedHeight,
  } = options;

  const table: EditorTableNode = {
    ...sourceTable,
    style: resolveEffectiveTableStyle(sourceTable, state.document.styles),
  };
  const nominalTableWidth = resolveTableWidthFromStylePx(
    table.style,
    contentWidth,
  );
  const tableCellSpacingPx = parseTableCellSpacingPx(
    table.style?.cellSpacing,
    nominalTableWidth,
  );
  const tableEntries = buildTableCellLayout(table);
  const resolvedColumnWidths = resolveTableColumnWidthsPx(
    sourceTable,
    contentWidth,
    state.document.styles,
  );
  const visualColumnCount = resolvedColumnWidths.length;
  const tableWidth =
    resolvedColumnWidths.reduce((total, width) => total + width, 0) +
    (visualColumnCount + 1) * tableCellSpacingPx;
  const tableLeft =
    originX + resolveTableLeftOffset(table, tableWidth, contentWidth);
  if (!table.gridCols || table.gridCols.length < visualColumnCount) {
    for (const entry of tableEntries) {
      if (Math.max(1, entry.colSpan) !== 1) continue;
      const cell = table.rows[entry.rowIndex]?.cells[entry.cellIndex];
      if (!cell) continue;
      const firstParagraph = cell.blocks.find(
        (block) => block.type === "paragraph",
      );
      const direction =
        cell.style?.textDirection ??
        firstParagraph?.style?.textDirection ??
        null;
      if (
        direction !== "tbRl" &&
        direction !== "btLr" &&
        direction !== "lrTbV" &&
        direction !== "tbRlV"
      )
        continue;
      let glyphWidth = 0;
      for (const block of cell.blocks) {
        if (block.type !== "paragraph") continue;
        glyphWidth = Math.max(
          glyphWidth,
          estimateStackedColumnWidth(block, state),
        );
      }
      if (glyphWidth <= 0) continue;
      const padding = resolveCellPadding(cell);
      const needed =
        glyphWidth +
        padding.left +
        padding.right +
        resolveBorder(cell.style?.borderLeft ?? cell.style?.borderStart).width +
        resolveBorder(cell.style?.borderRight ?? cell.style?.borderEnd).width;
      const col = entry.visualColumnIndex;
      if (needed > (resolvedColumnWidths[col] ?? 0)) {
        resolvedColumnWidths[col] = needed;
      }
    }
  }

  const rowSpacingsPx = resolveTableRowCellSpacingsPx({
    table,
    tableStyle: table.style,
    tableWidthPx: nominalTableWidth,
  });
  const rowTableWidthsPx = table.rows.map((_, rowIndex) =>
    resolveTableRowTableWidthPx({
      table,
      rowIndex,
      contentWidthPx: contentWidth,
      fallbackTableWidthPx: tableWidth,
    }),
  );
  const rowColumnGeometry = buildRowColumnGeometry({
    baseColumnWidths: resolvedColumnWidths,
    tableWidthPx: tableWidth,
    rowSpacingsPx,
    rowTableWidthsPx,
  });
  const rowColumnOffsets = rowColumnGeometry.map(
    (geometry) => geometry.columnOffsets,
  );
  const rowLeftOffsets = table.rows.map((row, rowIndex): number => {
    if (!row.propertyExceptions) return 0;
    const rowStyle = { ...table.style, ...row.propertyExceptions };
    const rowWidth =
      rowColumnGeometry[rowIndex]?.columnWidths.reduce(
        (sum, width) => sum + width,
        0,
      ) ?? tableWidth;
    const totalRowWidth =
      rowWidth + (visualColumnCount + 1) * (rowSpacingsPx[rowIndex] ?? 0);
    const rowLeft = resolveTableLeftOffset(
      { ...table, style: rowStyle },
      totalRowWidth,
      contentWidth,
    );
    return rowLeft - resolveTableLeftOffset(table, tableWidth, contentWidth);
  });
  const columnOffsets = rowColumnOffsets[0] ?? [0];

  // Effective row styles used in all three passes.
  const effectiveRowStyles = table.rows.map(
    (row, rowIndex): EditorTableRowStyle | undefined => {
      const entry = tableEntries.find(
        (candidate): boolean => candidate.rowIndex === rowIndex,
      );
      return entry
        ? resolveEffectiveTableCellFormatting({
            table: sourceTable,
            rowIndex,
            cellIndex: entry.cellIndex,
            visualColumnIndex: entry.visualColumnIndex,
            columnCount: visualColumnCount,
            styles: state.document.styles,
          }).rowStyle
        : row.style;
    },
  );

  // Pass 1: resolve cell geometry and project paragraph layouts.
  const { prepared, unsupported } = prepareCells({
    table,
    sourceTable,
    tableEntries,
    columnOffsets,
    rowColumnOffsets,
    rowSpacingsPx,
    cellSpacingPx: tableCellSpacingPx,
    visualColumnCount,
    effectiveRowStyles,
    state,
    pageIndex,
  });

  // Pass 2: compute row heights from content.
  const rowHeights = resolveRowHeights({
    prepared,
    table,
    effectiveRowStyles,
    estimatedHeight,
  });

  const rowOffsets = buildTableRowOffsets(rowHeights, rowSpacingsPx);

  // Pass 3: assemble final positioned cell entries.
  const cells = assembleCellEntries({
    prepared,
    rowHeights,
    rowOffsets,
    columnOffsets,
    rowColumnOffsets,
    rowLeftOffsets,
    tableLeft,
    originY,
    table,
  });
  resolveAdjacentCellBorders(cells);

  const maxRowWidth = Math.max(
    0,
    ...rowTableWidthsPx.map(
      (width, rowIndex) => width + (rowLeftOffsets[rowIndex] ?? 0),
    ),
  );
  return {
    tableId: table.id,
    left: tableLeft,
    top: originY,
    width: Math.max(tableWidth, maxRowWidth),
    height: resolveTableHeightFromRowOffsets(
      rowHeights,
      rowOffsets,
      rowSpacingsPx,
    ),
    rowHeights,
    cells,
    unsupported: Array.from(new Set(unsupported)),
  };
}
