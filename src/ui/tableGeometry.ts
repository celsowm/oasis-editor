import {
  findParagraphLocation,
  findParagraphTablePathLocation,
  getActiveSectionIndex,
  getBlockParagraphs,
  getDocumentPageSettings,
  getLayoutPageSettings,
  getDocumentSections,
  getPageContentWidth,
  resolveEffectiveTableCellFormatting,
  resolveEffectiveTableStyle,
  type EditorNamedStyle,
  type EditorBlockNode,
  type EditorDocument,
  type EditorState,
  type EditorTableCellNode,
  type EditorTableNode,
} from "@/core/model.js";
import { resolveCachedTableCellParagraph } from "@/layoutProjection/tableCellParagraphCache.js";
import {
  distributeAutoFitWidths,
  measureAutoFitColumns,
  resolvePreferredAutoFitWidths,
  type AutoFitColumn,
} from "@/core/tableAutoFit.js";
import { applyCellWidthPreferences } from "@/core/tablePreferredWidths.js";
import {
  measureParagraphMinContentWidthPx,
  measureParagraphMaxContentWidthPx,
} from "./textMeasurement.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import { PX_PER_POINT as POINT_TO_PX } from "@/core/units.js";
import { NO_WRAP_MEASURE_WIDTH_PX } from "@/core/layoutConstants.js";
import {
  buildRowColumnGeometry,
  parseTableCellSpacingPx,
  resolveTableRowCellSpacingsPx,
  resolveTableRowTableWidthPx,
  resolveTableWidthFromStylePx,
} from "@/core/tableCellSpacing.js";
const MIN_TABLE_CELL_CONTENT_WIDTH_PX = 24;
const DEFAULT_CELL_PADDING_LEFT_RIGHT_PX = 7.2;

function toPx(valuePt: number): number {
  return valuePt * POINT_TO_PX;
}

function resolveHorizontalCellPaddingPx(cell: EditorTableCellNode): number {
  if (
    typeof cell.style?.padding === "number" &&
    Number.isFinite(cell.style.padding)
  ) {
    return Math.max(0, toPx(cell.style.padding)) * 2;
  }
  const left =
    cell.style?.paddingLeft !== undefined
      ? toPx(cell.style.paddingLeft)
      : cell.style?.paddingStart !== undefined
        ? toPx(cell.style.paddingStart)
        : DEFAULT_CELL_PADDING_LEFT_RIGHT_PX;
  const right =
    cell.style?.paddingRight !== undefined
      ? toPx(cell.style.paddingRight)
      : cell.style?.paddingEnd !== undefined
        ? toPx(cell.style.paddingEnd)
        : DEFAULT_CELL_PADDING_LEFT_RIGHT_PX;
  return Math.max(0, left + right);
}

function resolveHorizontalCellBordersPx(cell: EditorTableCellNode): number {
  const left = cell.style?.borderLeft ?? cell.style?.borderStart;
  const right = cell.style?.borderRight ?? cell.style?.borderEnd;
  const leftPx = left ? Math.max(0, toPx(left.width)) : 1;
  const rightPx = right ? Math.max(0, toPx(right.width)) : 1;
  return leftPx + rightPx;
}

function rowGapWidthPx(
  value: number | string | undefined,
  tableWidth: number,
): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value * POINT_TO_PX;
  }
  if (typeof value === "string" && value.trim().endsWith("%")) {
    const percent = Number.parseFloat(value.trim().slice(0, -1));
    return Number.isFinite(percent) && percent > 0
      ? (tableWidth * percent) / 100
      : 0;
  }
  return 0;
}

/**
 * `w:wBefore` / `w:wAfter` make the columns a row skips at least as wide as
 * the row asks during AutoFit, shared across the skipped span.
 */
function applyRowGapWidthConstraints(
  columns: AutoFitColumn[],
  table: EditorTableNode,
  count: number,
  tableWidth: number,
): void {
  const apply = (start: number, span: number, width: number): void => {
    const safeStart = Math.max(0, Math.min(count, start));
    const safeSpan = Math.max(0, Math.min(span, count - safeStart));
    if (safeSpan === 0 || !(width > 0)) return;
    const covered = columns.slice(safeStart, safeStart + safeSpan);
    for (const key of ["min", "max"] as const) {
      const have = covered.reduce((total, column) => total + column[key], 0);
      const deficit = width - have;
      if (deficit <= 0) continue;
      for (const column of covered) {
        column[key] += deficit / safeSpan;
        column.max = Math.max(column.min, column.max);
      }
    }
  };
  for (const row of table.rows) {
    if (row.style?.hidden) continue;
    const gridBefore = Math.max(0, Math.floor(row.style?.gridBefore ?? 0));
    const gridAfter = Math.max(0, Math.floor(row.style?.gridAfter ?? 0));
    if (gridBefore > 0) {
      apply(0, gridBefore, rowGapWidthPx(row.style?.widthBefore, tableWidth));
    }
    if (gridAfter > 0) {
      apply(
        count - gridAfter,
        gridAfter,
        rowGapWidthPx(row.style?.widthAfter, tableWidth),
      );
    }
  }
}

/** Shared width budget for pagination, painting and editing. */
export function resolveTableColumnWidthsPx(
  table: EditorTableNode,
  pageContentWidthPx: number,
  styles?: Record<string, EditorNamedStyle>,
): number[] {
  const source = table.segmentRows?.sourceTable ?? table;
  const effective = resolveEffectiveTableStyle(source, styles);
  const tableWidth = resolveTableWidthFromStylePx(
    effective,
    pageContentWidthPx,
  );
  const grid = source.gridCols;
  const entries = buildTableCellLayout(source);
  let count = Math.max(
    1,
    grid?.length ?? 0,
    ...entries.map((entry) => entry.visualColumnIndex + entry.colSpan),
  );
  for (const row of source.rows) {
    if (row.style?.hidden) continue;
    const gridBefore = Math.max(0, Math.floor(row.style?.gridBefore ?? 0));
    const gridAfter = Math.max(0, Math.floor(row.style?.gridAfter ?? 0));
    const span = row.cells.reduce(
      (total, cell): number => total + Math.max(1, cell.colSpan ?? 1),
      0,
    );
    count = Math.max(count, gridBefore + span + gridAfter);
  }
  const spacing = parseTableCellSpacingPx(effective.cellSpacing, tableWidth);
  const budget = Math.max(count, tableWidth - (count + 1) * spacing);
  const hasExplicitTableWidth =
    typeof effective.width === "number" ||
    (typeof effective.width === "string" &&
      effective.width.trim().endsWith("%"));
  const formattingByEntry = new Map<
    (typeof entries)[number],
    ReturnType<typeof resolveEffectiveTableCellFormatting>
  >();
  const formattingFor = (
    entry: (typeof entries)[number],
  ): ReturnType<typeof resolveEffectiveTableCellFormatting> => {
    const cached = formattingByEntry.get(entry);
    if (cached) return cached;
    const formatting = resolveEffectiveTableCellFormatting({
      table: source,
      rowIndex: entry.rowIndex,
      cellIndex: entry.cellIndex,
      visualColumnIndex: entry.visualColumnIndex,
      columnCount: count,
      styles,
    });
    formattingByEntry.set(entry, formatting);
    return formatting;
  };
  if (effective.layout === "autofit") {
    const measureContent = (
      entry: (typeof entries)[number],
      includePreferred: boolean,
    ): { min: number; max: number } => {
      const cell = source.rows[entry.rowIndex]!.cells[entry.cellIndex]!;
      const formatting = formattingFor(entry);
      const styledCell = { ...cell, style: formatting.cellStyle };
      const chrome =
        resolveHorizontalCellPaddingPx(styledCell) +
        resolveHorizontalCellBordersPx(styledCell);
      const preferred = formatting.cellStyle.width;
      const preferredPx = includePreferred
        ? typeof preferred === "number"
          ? toPx(preferred)
          : preferred?.endsWith("%")
            ? (tableWidth * Number.parseFloat(preferred)) / 100
            : 0
        : 0;
      let min = chrome;
      let max = Number.isFinite(preferredPx)
        ? Math.max(chrome, preferredPx)
        : chrome;
      for (const block of cell.blocks) {
        if (block.type !== "paragraph") continue;
        const paragraph = resolveCachedTableCellParagraph(
          block,
          formatting,
          styles,
        );
        const natural = measureParagraphMaxContentWidthPx(paragraph, styles);
        const minimum = formatting.cellStyle.noWrap
          ? natural
          : measureParagraphMinContentWidthPx(paragraph, styles);
        min = Math.max(min, minimum + chrome);
        max = Math.max(max, natural + chrome);
      }
      return { min, max };
    };

    if (!hasExplicitTableWidth) {
      // Automatic width: content widths and cell preferences size the table.
      const columns = measureAutoFitColumns(
        entries,
        count,
        grid,
        spacing,
        (entry) => measureContent(entry, true),
      );
      applyRowGapWidthConstraints(columns, source, count, tableWidth);
      return distributeAutoFitWidths(columns, budget);
    }

    // Explicit AutoFit width: keep the preferred grid (cell widths and
    // percentages, then table scaling), and expand columns whose longest
    // unbreakable word does not fit at the expense of their neighbours.
    const baseAvailable = Math.max(
      count,
      pageContentWidthPx - (count + 1) * spacing,
    );
    const baseGrid =
      grid && grid.length >= count
        ? grid.map((width) =>
            Number.isFinite(width) && width > 0 ? width * POINT_TO_PX : 4,
          )
        : Array.from({ length: count }, () => baseAvailable / count);
    const preferred = applyCellWidthPreferences(
      baseGrid,
      entries.map((entry) => ({
        rowIndex: entry.rowIndex,
        visualColumnIndex: entry.visualColumnIndex,
        colSpan: entry.colSpan,
        width: formattingFor(entry).cellStyle.width,
      })),
      budget,
    );
    let preferredGrid = preferred.widths;
    const targetColumns = hasExplicitTableWidth
      ? Math.max(count, tableWidth - (count + 1) * spacing)
      : undefined;
    const preferredTotal = preferredGrid.reduce(
      (total, width) => total + width,
      0,
    );
    if (targetColumns !== undefined && preferredTotal > 0) {
      const scale = targetColumns / preferredTotal;
      preferredGrid = preferredGrid.map((width) => width * scale);
    } else if (preferredTotal > baseAvailable * 1.5 && preferredTotal > 0) {
      const scale = baseAvailable / preferredTotal;
      preferredGrid = preferredGrid.map((width) => width * scale);
    }
    const columns = measureAutoFitColumns(
      entries,
      count,
      preferredGrid,
      spacing,
      (entry) => measureContent(entry, false),
    );
    applyRowGapWidthConstraints(columns, source, count, tableWidth);
    return resolvePreferredAutoFitWidths(
      columns,
      preferredGrid,
      Math.max(
        baseAvailable,
        preferredGrid.reduce((total, width) => total + width, 0),
      ),
      preferred.percentageCells,
    );
  }
  if (grid && grid.length >= count) {
    const total = grid.reduce((a, b) => a + b, 0);
    const scale = total > 0 ? budget / total : 1;
    return grid.map((w) => w * scale);
  }
  return Array(count).fill(budget / count);
}

function storyContainsParagraph(
  blocks: readonly EditorBlockNode[],
  paragraphId: string,
): boolean {
  return blocks.some((block): boolean =>
    getBlockParagraphs(block).some(
      (paragraph): boolean => paragraph.id === paragraphId,
    ),
  );
}

function resolveParagraphStory(
  document: EditorDocument,
  paragraphId: string,
  activeSectionIndex: number,
): EditorBlockNode[] | null {
  const paragraphLocation = findParagraphLocation(document, paragraphId);
  if (!paragraphLocation) return null;
  if (paragraphLocation.zone === "footnote") {
    const footnoteId = paragraphLocation.footnoteId;
    return footnoteId
      ? (document.footnotes?.items[footnoteId]?.blocks ?? null)
      : null;
  }

  const sections = getDocumentSections(document);
  const sectionIndex = Math.max(
    0,
    Math.min(activeSectionIndex, sections.length - 1),
  );
  const section = sections[sectionIndex];
  if (!section) return null;
  if (paragraphLocation.zone === "main") return section.blocks;

  const candidates =
    paragraphLocation.zone === "header"
      ? [section.header, section.firstPageHeader, section.evenPageHeader]
      : [section.footer, section.firstPageFooter, section.evenPageFooter];
  return (
    candidates.find((blocks): blocks is EditorBlockNode[] =>
      Boolean(blocks && storyContainsParagraph(blocks, paragraphId)),
    ) ?? null
  );
}

function resolveCellContentWidthPx(
  table: EditorTableNode,
  rowIndex: number,
  cellIndex: number,
  parentContentWidthPx: number,
  styles?: Record<string, EditorNamedStyle>,
): { cell: EditorTableCellNode; width: number } | null {
  const row = table.rows[rowIndex];
  const cell = row?.cells[cellIndex];
  if (!cell) return null;

  const columnWidths = resolveTableColumnWidthsPx(
    table,
    parentContentWidthPx,
    styles,
  );
  const matched = buildTableCellLayout(table).find(
    (entry): boolean =>
      entry.rowIndex === rowIndex && entry.cellIndex === cellIndex,
  );
  const visualCol = matched?.visualColumnIndex ?? 0;
  const colSpan = Math.max(1, matched?.colSpan ?? cell.colSpan ?? 1);
  const formatting = resolveEffectiveTableCellFormatting({
    table,
    rowIndex,
    cellIndex,
    visualColumnIndex: visualCol,
    columnCount: columnWidths.length,
    styles,
  });
  if (formatting.cellStyle.noWrap)
    return { cell, width: NO_WRAP_MEASURE_WIDTH_PX };
  const styledCell = { ...cell, style: formatting.cellStyle };

  const effectiveTable = resolveEffectiveTableStyle(table, styles);
  const nominalTableWidth = resolveTableWidthFromStylePx(
    effectiveTable,
    parentContentWidthPx,
  );
  const tableSpacing = parseTableCellSpacingPx(
    effectiveTable.cellSpacing,
    nominalTableWidth,
  );
  const tableWidth =
    columnWidths.reduce((total, width): number => total + width, 0) +
    (columnWidths.length + 1) * tableSpacing;
  const rowSpacings = resolveTableRowCellSpacingsPx({
    table,
    tableStyle: effectiveTable,
    tableWidthPx: nominalTableWidth,
  });
  const rowSpacing = rowSpacings[rowIndex] ?? 0;
  const rowTableWidth = resolveTableRowTableWidthPx({
    table,
    rowIndex,
    contentWidthPx: parentContentWidthPx,
    fallbackTableWidthPx: tableWidth,
  });
  const rowGeometry = buildRowColumnGeometry({
    baseColumnWidths: columnWidths,
    tableWidthPx: rowTableWidth,
    rowSpacingsPx: [rowSpacing],
  })[0];
  if (!rowGeometry) return null;

  let cellWidth = 0;
  for (
    let index = visualCol;
    index < Math.min(visualCol + colSpan, rowGeometry.columnWidths.length);
    index += 1
  ) {
    cellWidth += rowGeometry.columnWidths[index] ?? 0;
  }
  cellWidth += Math.max(0, colSpan - 1) * rowSpacing;
  if (cellWidth <= 0) return null;

  const horizontalChrome =
    resolveHorizontalCellBordersPx(styledCell) +
    resolveHorizontalCellPaddingPx(styledCell);
  return {
    cell,
    width: Math.max(
      MIN_TABLE_CELL_CONTENT_WIDTH_PX,
      cellWidth - horizontalChrome,
    ),
  };
}

/**
 * Returns the inner content width (in CSS pixels) of the cell that contains the
 * paragraph with the given id. For nested tables, each table is resolved
 * relative to the content width of its parent cell rather than the page.
 */
export function getTableCellContentWidthForParagraph(
  document: EditorDocument,
  paragraphId: string,
  activeSectionIndex: number,
): number | null {
  const tableLocation = findParagraphTablePathLocation(
    document,
    paragraphId,
    activeSectionIndex,
  );
  if (!tableLocation) return null;

  let blocks = resolveParagraphStory(document, paragraphId, activeSectionIndex);
  if (!blocks) return null;

  let availableWidth = getPageContentWidth(
    getLayoutPageSettings(getDocumentPageSettings(document), document.settings),
  );
  for (const segment of tableLocation.tablePath) {
    const table = blocks[segment.tableBlockIndex];
    if (!table || table.type !== "table") return null;
    const resolved = resolveCellContentWidthPx(
      table,
      segment.rowIndex,
      segment.cellIndex,
      availableWidth,
      document.styles,
    );
    if (!resolved) return null;
    availableWidth = resolved.width;
    blocks = resolved.cell.blocks;
  }

  return availableWidth;
}

export function getTableCellContentWidthForParagraphInState(
  state: EditorState,
  paragraphId: string,
): number | null {
  return getTableCellContentWidthForParagraph(
    state.document,
    paragraphId,
    getActiveSectionIndex(state),
  );
}
