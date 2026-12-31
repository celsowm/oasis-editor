import {
  resolveParagraphSpacingBefore,
  resolveParagraphSpacingAfter,
} from "@/core/model.js";
import type {
  EditorBlockNode,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import { domTextMeasurer } from "@/ui/textMeasurement.js";
import { resolveTableColumnWidthsPx } from "@/ui/tableGeometry.js";
import {
  buildTableCellLayout,
  type TableCellLayoutEntry,
} from "@/core/tableLayout.js";
import {
  resolveEffectiveTableCellFormatting,
  resolveEffectiveTableStyle,
} from "@/core/model.js";
import {
  buildRowColumnGeometry,
  buildTableRowOffsets,
  parseTableCellSpacingPx,
  resolveTableHeightFromRowOffsets,
  resolveTableRowCellSpacingsPx,
  resolveTableRowTableWidthPx,
  resolveTableWidthFromStylePx,
} from "@/core/tableCellSpacing.js";
import {
  estimateParagraphBlockHeight,
  getEffectiveParagraphStyle,
  projectParagraphLayout,
  shouldCollapseContextualSpacing,
  type LayoutProjectionContext,
} from "./paragraphPagination.js";
import { getParagraphBorderInsets } from "./paragraphBorders.js";
import { resolveCachedTableCellParagraph } from "./tableCellParagraphCache.js";
import {
  findClosingMarkLine,
  getHideMarkLastParagraph,
  isRotatedCellTextDirection,
} from "./tableHideMark.js";
import {
  PX_PER_POINT as POINT_TO_PX,
  DEFAULT_FONT_SIZE_PX as DEFAULT_FONT_SIZE,
} from "@/core/units.js";
import { NO_WRAP_MEASURE_WIDTH_PX } from "@/core/layoutConstants.js";
import type { ResolvedTableCellFormatting } from "@/core/tableStyleResolver.js";

const DEFAULT_LINE_HEIGHT = 1.15;
const DEFAULT_TABLE_CELL_HORIZONTAL_PADDING_PX = 14.4;
const MIN_TABLE_CELL_CONTENT_WIDTH_PX = 24;
const DEFAULT_TABLE_SEGMENT_VERTICAL_SPACING = 0;
const DEFAULT_TABLE_ROW_VERTICAL_SPACING = 0;

function getCellHorizontalChromePx(
  cell: EditorTableNode["rows"][number]["cells"][number],
): number {
  const padLeft =
    cell.style?.padding !== undefined
      ? cell.style.padding * POINT_TO_PX
      : cell.style?.paddingLeft !== undefined
        ? cell.style.paddingLeft * POINT_TO_PX
        : cell.style?.paddingStart !== undefined
          ? cell.style.paddingStart * POINT_TO_PX
          : DEFAULT_TABLE_CELL_HORIZONTAL_PADDING_PX / 2;
  const padRight =
    cell.style?.padding !== undefined
      ? cell.style.padding * POINT_TO_PX
      : cell.style?.paddingRight !== undefined
        ? cell.style.paddingRight * POINT_TO_PX
        : cell.style?.paddingEnd !== undefined
          ? cell.style.paddingEnd * POINT_TO_PX
          : DEFAULT_TABLE_CELL_HORIZONTAL_PADDING_PX / 2;
  const leftBorder = cell.style?.borderLeft ?? cell.style?.borderStart;
  const rightBorder = cell.style?.borderRight ?? cell.style?.borderEnd;
  const borderLeft = leftBorder
    ? Math.max(0, leftBorder.width * POINT_TO_PX)
    : 1;
  const borderRight = rightBorder
    ? Math.max(0, rightBorder.width * POINT_TO_PX)
    : 1;
  return Math.max(0, padLeft + padRight + borderLeft + borderRight);
}

function getCellVerticalChromePx(
  cell: EditorTableNode["rows"][number]["cells"][number],
): number {
  const padTop =
    cell.style?.padding !== undefined
      ? cell.style.padding * POINT_TO_PX
      : cell.style?.paddingTop !== undefined
        ? cell.style.paddingTop * POINT_TO_PX
        : 0;
  const padBottom =
    cell.style?.padding !== undefined
      ? cell.style.padding * POINT_TO_PX
      : cell.style?.paddingBottom !== undefined
        ? cell.style.paddingBottom * POINT_TO_PX
        : 0;
  const borderTop = cell.style?.borderTop
    ? Math.max(0, cell.style.borderTop.width * POINT_TO_PX)
    : 1;
  const borderBottom = cell.style?.borderBottom
    ? Math.max(0, cell.style.borderBottom.width * POINT_TO_PX)
    : 1;
  return Math.max(0, padTop + padBottom + borderTop + borderBottom);
}

function getTableCellContentWidth(
  cell: EditorTableNode["rows"][number]["cells"][number],
  fallbackContentWidth?: number,
  columnWidthPx?: number,
): number | undefined {
  if (
    typeof columnWidthPx === "number" &&
    Number.isFinite(columnWidthPx) &&
    columnWidthPx > 0
  ) {
    return Math.max(
      MIN_TABLE_CELL_CONTENT_WIDTH_PX,
      columnWidthPx - getCellHorizontalChromePx(cell),
    );
  }
  if (typeof cell.style?.width !== "number") {
    return fallbackContentWidth;
  }

  const widthPx = cell.style.width * POINT_TO_PX;
  const horizontalPaddingPx =
    cell.style.padding !== undefined
      ? cell.style.padding * POINT_TO_PX * 2
      : DEFAULT_TABLE_CELL_HORIZONTAL_PADDING_PX;

  return Math.max(
    MIN_TABLE_CELL_CONTENT_WIDTH_PX,
    widthPx - horizontalPaddingPx,
  );
}

function parseTableRowHeightToPx(
  height: number | string | undefined,
): number | null {
  if (typeof height === "number" && Number.isFinite(height)) {
    return Math.max(0, height * POINT_TO_PX);
  }
  if (typeof height !== "string") {
    return null;
  }
  const trimmed = height.trim().toLowerCase();
  if (!trimmed || trimmed.includes("%")) {
    return null;
  }
  if (trimmed.endsWith("pt")) {
    const parsed = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(parsed) ? Math.max(0, parsed * POINT_TO_PX) : null;
  }
  if (trimmed.endsWith("px")) {
    const parsed = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
  }
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, parsed * POINT_TO_PX) : null;
}

interface TableColumnGeometry {
  styles?: Record<string, EditorNamedStyle>;
  cellColumnWidth: Map<string, number>;
}

interface TableLayoutIndex {
  entries: TableCellLayoutEntry[];
  columnCount: number;
  firstEntryByRow: Array<TableCellLayoutEntry | undefined>;
  entryByRowAndCell: Array<Array<TableCellLayoutEntry | undefined>>;
}

const tableLayoutIndexCache = new WeakMap<EditorTableNode, TableLayoutIndex>();

function getCachedTableLayoutIndex(table: EditorTableNode): TableLayoutIndex {
  const cached = tableLayoutIndexCache.get(table);
  if (cached) return cached;

  const entries = buildTableCellLayout(table);
  const firstEntryByRow: Array<TableCellLayoutEntry | undefined> = [];
  const entryByRowAndCell: Array<Array<TableCellLayoutEntry | undefined>> = [];
  let columnCount = 1;
  for (const entry of entries) {
    firstEntryByRow[entry.rowIndex] ??= entry;
    (entryByRowAndCell[entry.rowIndex] ??= [])[entry.cellIndex] = entry;
    columnCount = Math.max(
      columnCount,
      entry.visualColumnIndex + Math.max(1, entry.colSpan),
    );
  }

  const index = {
    entries,
    columnCount,
    firstEntryByRow,
    entryByRowAndCell,
  };
  tableLayoutIndexCache.set(table, index);
  return index;
}

const tableColumnGeometryCache = new WeakMap<
  EditorTableNode,
  Map<number, TableColumnGeometry>
>();

function getCachedTableColumnGeometry(
  table: EditorTableNode,
  contentWidthPx: number,
  styles?: Record<string, EditorNamedStyle>,
): TableColumnGeometry {
  let perTable = tableColumnGeometryCache.get(table);
  if (!perTable) {
    perTable = new Map();
    tableColumnGeometryCache.set(table, perTable);
  }
  const key = contentWidthPx;
  let geometry = perTable.get(key);
  if (geometry && geometry.styles === styles) return geometry;

  const columnWidths = resolveTableColumnWidthsPx(
    table,
    contentWidthPx,
    styles,
  );
  const effectiveTable = resolveEffectiveTableStyle(table, styles);
  const nominalTableWidth = resolveTableWidthFromStylePx(
    effectiveTable,
    contentWidthPx,
  );
  const tableSpacing = parseTableCellSpacingPx(
    effectiveTable.cellSpacing,
    nominalTableWidth,
  );
  const tableWidth =
    columnWidths.reduce((sum, width): number => sum + width, 0) +
    (columnWidths.length + 1) * tableSpacing;
  const rowSpacings = resolveTableRowCellSpacingsPx({
    table,
    tableStyle: effectiveTable,
    tableWidthPx: nominalTableWidth,
  });
  const rowTableWidths = table.rows.map((_, rowIndex) =>
    resolveTableRowTableWidthPx({
      table,
      rowIndex,
      contentWidthPx,
      fallbackTableWidthPx: tableWidth,
    }),
  );
  const rowGeometry = buildRowColumnGeometry({
    baseColumnWidths: columnWidths,
    tableWidthPx: tableWidth,
    rowSpacingsPx: rowSpacings,
    rowTableWidthsPx: rowTableWidths,
  });
  const entries = getCachedTableLayoutIndex(table).entries;
  const cellColumnWidth = new Map<string, number>();
  for (const entry of entries) {
    const geometry = rowGeometry[entry.rowIndex] ?? rowGeometry[0];
    const rowColumns = geometry?.columnWidths ?? columnWidths;
    const spacing = rowSpacings[entry.rowIndex] ?? 0;
    let total = 0;
    for (
      let index = entry.visualColumnIndex;
      index <
      Math.min(entry.visualColumnIndex + entry.colSpan, rowColumns.length);
      index += 1
    ) {
      total += rowColumns[index] ?? 0;
    }
    cellColumnWidth.set(
      `${entry.rowIndex}:${entry.cellIndex}`,
      total + Math.max(0, entry.colSpan - 1) * spacing,
    );
  }

  geometry = { cellColumnWidth, styles };
  perTable.set(key, geometry);
  return geometry;
}

function estimateCellBlockHeight(
  block: EditorBlockNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth: number | undefined,
  measurer: ITextMeasurer,
  defaultTabStop: number | undefined,
  context?: LayoutProjectionContext,
): number {
  if (block.type === "table") {
    return estimateTableBlockHeight(
      block,
      styles,
      contentWidth,
      measurer,
      defaultTabStop,
      context,
    );
  }
  return estimateParagraphBlockHeight(
    block,
    styles,
    contentWidth,
    measurer,
    {},
    defaultTabStop,
    context,
  );
}

/**
 * A cell's last paragraph with `w:hideMark` hides its closing mark line after
 * a hard line break, with the paragraph's space after, but keeps the text
 * lines and space before.
 */
function estimateParagraphBlockHeightWithHideMark(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth: number | undefined,
  measurer: ITextMeasurer,
  defaultTabStop: number | undefined,
  context?: LayoutProjectionContext,
): number {
  const layout = projectParagraphLayout(
    paragraph,
    undefined,
    undefined,
    styles,
    contentWidth,
    measurer,
    defaultTabStop,
    context,
  );
  if (!findClosingMarkLine(layout)) {
    return estimateParagraphBlockHeight(
      paragraph,
      styles,
      contentWidth,
      measurer,
      {},
      defaultTabStop,
      context,
    );
  }
  const paragraphStyle = getEffectiveParagraphStyle(paragraph, styles);
  const spacingBefore = resolveParagraphSpacingBefore(paragraphStyle);
  const insets = getParagraphBorderInsets(paragraphStyle);
  const visibleLinesHeight = layout.lines
    .slice(0, -1)
    .reduce((sum, line): number => sum + line.height, 0);
  return spacingBefore + visibleLinesHeight + insets.top;
}

interface RotatedCellMetrics {
  acrossHeightPx: number;
  flowLengthPx: number;
  lineThicknessPx: number;
  nestedHeightPx: number;
}

function measureRotatedCellMetrics(options: {
  cell: EditorTableCellNode;
  wrapWidth: number;
  cellContentWidth: number | undefined;
  styles: Record<string, EditorNamedStyle> | undefined;
  measurer: ITextMeasurer;
  defaultTabStop: number | undefined;
  context?: LayoutProjectionContext;
}): RotatedCellMetrics {
  const {
    cell,
    wrapWidth,
    cellContentWidth,
    styles,
    measurer,
    defaultTabStop,
    context,
  } = options;
  const hideMarkTail = getHideMarkLastParagraph(cell);
  let acrossHeightPx = 0;
  let flowLengthPx = 0;
  let lineThicknessPx = 0;
  let nestedHeightPx = 0;

  for (let blockIndex = 0; blockIndex < cell.blocks.length; blockIndex += 1) {
    const block = cell.blocks[blockIndex]!;
    if (block.type === "table") {
      nestedHeightPx += estimateTableBlockHeight(
        block,
        styles,
        cellContentWidth,
        measurer,
        defaultTabStop,
        context,
      );
      continue;
    }
    const isLastBlock = blockIndex === cell.blocks.length - 1;
    if (hideMarkTail?.empty === true && isLastBlock) {
      continue;
    }
    const paragraphStyle = getEffectiveParagraphStyle(block, styles);
    const spacingBefore = resolveParagraphSpacingBefore(paragraphStyle);
    const spacingAfter = resolveParagraphSpacingAfter(paragraphStyle);
    const layout = projectParagraphLayout(
      block,
      undefined,
      undefined,
      styles,
      wrapWidth,
      measurer,
      defaultTabStop,
      context,
    );
    const closingMark =
      hideMarkTail && !hideMarkTail.empty && isLastBlock
        ? findClosingMarkLine(layout)
        : null;
    const linesBottom =
      layout.lines.length > 0
        ? Math.max(
            ...layout.lines.map((line): number => line.top + line.height),
          )
        : 1;
    const visibleLinesBottom = closingMark ? closingMark.top : linesBottom;
    const effectiveSpacingAfter = closingMark ? 0 : spacingAfter;
    const paragraphHeight = Math.max(
      1,
      spacingBefore + visibleLinesBottom + effectiveSpacingAfter,
    );
    acrossHeightPx += paragraphHeight;
    const visibleLines = closingMark ? layout.lines.slice(0, -1) : layout.lines;
    if (visibleLines.length > 0) {
      lineThicknessPx = Math.max(
        lineThicknessPx,
        ...visibleLines.map((line): number => line.height),
      );
      flowLengthPx = Math.max(
        flowLengthPx,
        ...visibleLines.map((line): number => {
          const last = line.slots[line.slots.length - 1];
          return last ? last.left : 0;
        }),
      );
    } else {
      lineThicknessPx = Math.max(lineThicknessPx, paragraphHeight);
      flowLengthPx = Math.max(flowLengthPx, paragraphHeight);
    }
  }

  return { acrossHeightPx, flowLengthPx, lineThicknessPx, nestedHeightPx };
}

function estimateRotatedCellRowHeight(options: {
  cell: EditorTableCellNode;
  cellContentWidth: number | undefined;
  explicitHeight: number | null;
  rowHeightRule: string | undefined;
  styles: Record<string, EditorNamedStyle> | undefined;
  measurer: ITextMeasurer;
  defaultTabStop: number | undefined;
  context?: LayoutProjectionContext;
}): number {
  const {
    cell,
    cellContentWidth,
    explicitHeight,
    rowHeightRule,
    styles,
    measurer,
    defaultTabStop,
    context,
  } = options;
  const verticalChromePx = getCellVerticalChromePx(cell);
  const hasExplicitHeight = explicitHeight !== null && explicitHeight > 0;
  const measure = (wrapWidth: number): RotatedCellMetrics =>
    measureRotatedCellMetrics({
      cell,
      wrapWidth,
      cellContentWidth,
      styles,
      measurer,
      defaultTabStop,
      context,
    });

  if (!hasExplicitHeight) {
    const metrics = measure(NO_WRAP_MEASURE_WIDTH_PX);
    return (
      Math.max(metrics.lineThicknessPx, metrics.flowLengthPx) +
      metrics.nestedHeightPx +
      verticalChromePx
    );
  }
  const wrapWidth = Math.max(
    MIN_TABLE_CELL_CONTENT_WIDTH_PX,
    explicitHeight - verticalChromePx,
  );
  if (rowHeightRule === "exact") {
    const metrics = measure(wrapWidth);
    return metrics.lineThicknessPx + metrics.nestedHeightPx + verticalChromePx;
  }
  const probe = measure(wrapWidth);
  const acrossWidth = cellContentWidth ?? Number.POSITIVE_INFINITY;
  if (probe.acrossHeightPx <= acrossWidth + 0.01) {
    return probe.lineThicknessPx + probe.nestedHeightPx + verticalChromePx;
  }
  const unwrapped = measure(NO_WRAP_MEASURE_WIDTH_PX);
  return unwrapped.flowLengthPx + unwrapped.nestedHeightPx + verticalChromePx;
}

export function resolveCellMeasurement(
  sourceCell: EditorTableCellNode,
  cellIndex: number,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth?: number,
  table?: EditorTableNode,
  rowIndex?: number,
): {
  cell: EditorTableCellNode;
  paragraphContentWidth: number | undefined;
  cellContentWidth: number | undefined;
} {
  const tableLayoutIndex = table ? getCachedTableLayoutIndex(table) : null;
  const columnCount = tableLayoutIndex?.columnCount ?? 1;
  const geometry =
    table && typeof contentWidth === "number"
      ? getCachedTableColumnGeometry(table, contentWidth, styles)
      : null;

  const entry =
    rowIndex !== undefined
      ? tableLayoutIndex?.entryByRowAndCell[rowIndex]?.[cellIndex]
      : undefined;
  const formatting =
    table && rowIndex !== undefined && entry
      ? resolveEffectiveTableCellFormatting({
          table,
          rowIndex,
          cellIndex,
          visualColumnIndex: entry.visualColumnIndex,
          columnCount,
          styles,
        })
      : undefined;
  const cell = {
    ...sourceCell,
    style: formatting?.cellStyle ?? sourceCell.style,
    blocks: sourceCell.blocks.map((block) =>
      block.type === "paragraph"
        ? resolveCachedTableCellParagraph(block, formatting, styles)
        : block,
    ),
  };

  let columnWidthPx: number | undefined;
  if (geometry && typeof rowIndex === "number") {
    const total = geometry.cellColumnWidth.get(`${rowIndex}:${cellIndex}`);
    if (total !== undefined && total > 0) columnWidthPx = total;
  }
  const cellContentWidth = getTableCellContentWidth(
    cell,
    contentWidth,
    columnWidthPx,
  );
  const paragraphContentWidth = cell.style?.noWrap
    ? NO_WRAP_MEASURE_WIDTH_PX
    : cellContentWidth;
  return { cell, paragraphContentWidth, cellContentWidth };
}

export function estimateTableRowHeight(
  row: EditorTableNode["rows"][number],
  styles: Record<string, EditorNamedStyle> | undefined,
  measurer: ITextMeasurer,
  defaultTabStop: number | undefined,
  contentWidth?: number,
  table?: EditorTableNode,
  rowIndex?: number,
  context?: LayoutProjectionContext,
): number {
  const tableLayoutIndex = table ? getCachedTableLayoutIndex(table) : null;
  const columnCount = tableLayoutIndex?.columnCount ?? 1;
  const rowFormatting =
    table && rowIndex !== undefined
      ? ((): ResolvedTableCellFormatting | undefined => {
          const entry = tableLayoutIndex?.firstEntryByRow[rowIndex];
          return entry
            ? resolveEffectiveTableCellFormatting({
                table,
                rowIndex,
                cellIndex: entry.cellIndex,
                visualColumnIndex: entry.visualColumnIndex,
                columnCount,
                styles,
              })
            : undefined;
        })()
      : undefined;
  const rowStyle = rowFormatting?.rowStyle ?? row.style;
  if (rowStyle?.hidden) {
    return 0;
  }
  const explicitHeight =
    rowStyle?.heightRule === "auto"
      ? null
      : parseTableRowHeightToPx(rowStyle?.height);
  if (
    rowStyle?.heightRule === "exact" &&
    explicitHeight !== null &&
    explicitHeight > 0
  )
    return explicitHeight;
  const cellHiddenEmpty: boolean[] = [];
  const cellHeights = row.cells.map((sourceCell, cellIndex): number => {
    if (sourceCell.vMerge === "continue") {
      return 0;
    }
    const { cell, paragraphContentWidth, cellContentWidth } =
      resolveCellMeasurement(
        sourceCell,
        cellIndex,
        styles,
        contentWidth,
        table,
        rowIndex,
      );
    const hideMarkTail = getHideMarkLastParagraph(cell);
    cellHiddenEmpty.push(
      hideMarkTail?.empty === true && cell.blocks.length === 1,
    );
    const direction =
      cell.style?.textDirection ??
      cell.blocks.find((block) => block.type === "paragraph")?.style
        ?.textDirection ??
      null;
    if (isRotatedCellTextDirection(direction)) {
      return estimateRotatedCellRowHeight({
        cell,
        cellContentWidth,
        explicitHeight,
        rowHeightRule: rowStyle?.heightRule,
        styles,
        measurer,
        defaultTabStop,
        context,
      });
    }
    let blockHeights = 0;
    let previous: EditorBlockNode | undefined;
    for (let blockIndex = 0; blockIndex < cell.blocks.length; blockIndex += 1) {
      const block = cell.blocks[blockIndex]!;
      const isLastBlock = blockIndex === cell.blocks.length - 1;
      if (hideMarkTail?.empty === true && isLastBlock) {
        previous = block;
        continue;
      }
      // Adjacent paragraphs share a gap, just as in canvas table layout.
      if (block.type === "paragraph" && previous?.type === "paragraph") {
        const after = resolveParagraphSpacingAfter(
          getEffectiveParagraphStyle(previous, styles),
        );
        const before = resolveParagraphSpacingBefore(
          getEffectiveParagraphStyle(block, styles),
        );
        blockHeights -=
          !context?.allowSpaceOfSameStyleInTable &&
          shouldCollapseContextualSpacing(previous, block, styles)
            ? after + before
            : context?.sumParagraphSpacing
              ? 0
              : Math.min(after, before);
      }
      previous = block;
      const hideMarkClosingCandidate =
        hideMarkTail !== null &&
        !hideMarkTail.empty &&
        isLastBlock &&
        block.type === "paragraph";
      blockHeights += hideMarkClosingCandidate
        ? estimateParagraphBlockHeightWithHideMark(
            block,
            styles,
            paragraphContentWidth,
            measurer,
            defaultTabStop,
            context,
          )
        : estimateCellBlockHeight(
            block,
            styles,
            paragraphContentWidth,
            measurer,
            defaultTabStop,
            context,
          );
    }
    let largestImageHeight = 0;
    for (const block of cell.blocks) {
      if (block.type !== "paragraph") continue;
      for (const run of block.runs) {
        if (run.kind === "image" && run.image.height > largestImageHeight) {
          const fitted =
            cellContentWidth !== undefined && run.image.width > cellContentWidth
              ? Math.floor(
                  run.image.height * (cellContentWidth / run.image.width),
                )
              : run.image.height;
          if (fitted > largestImageHeight) {
            largestImageHeight = fitted;
          }
        }
      }
    }
    return (
      Math.max(blockHeights, largestImageHeight) + getCellVerticalChromePx(cell)
    );
  });

  const allCellsHiddenEmpty =
    cellHiddenEmpty.length > 0 && cellHiddenEmpty.every(Boolean);
  const contentHeight = allCellsHiddenEmpty
    ? Math.max(...cellHeights)
    : Math.max(...cellHeights, DEFAULT_FONT_SIZE * DEFAULT_LINE_HEIGHT);
  return (
    Math.max(contentHeight, explicitHeight ?? 0) +
    DEFAULT_TABLE_ROW_VERTICAL_SPACING
  );
}

export function getTableHeaderRowCount(table: EditorTableNode): number {
  let count = 0;
  for (const row of table.rows) {
    if (!(row.style?.isHeader ?? row.isHeader)) {
      break;
    }
    count += 1;
  }
  return count;
}

function getTableRowGroupEndExclusive(
  table: EditorTableNode,
  rowIndex: number,
): number {
  const row = table.rows[rowIndex];
  if (!row) {
    return rowIndex + 1;
  }

  let endExclusive = rowIndex + 1;
  if (row.style?.cantSplit) {
    endExclusive = Math.max(endExclusive, rowIndex + 1);
  }
  for (const cell of row.cells) {
    const rowSpan = Math.max(
      1,
      cell.rowSpan ?? (cell.vMerge === "restart" ? 1 : 1),
    );
    endExclusive = Math.max(endExclusive, rowIndex + rowSpan);
  }

  return Math.min(table.rows.length, endExclusive);
}

export function getTableRowGroups(
  table: EditorTableNode,
): Array<{ startRowIndex: number; endRowIndexExclusive: number }> {
  const groups: Array<{ startRowIndex: number; endRowIndexExclusive: number }> =
    [];
  let groupStart = 0;
  let groupEndExclusive = 0;

  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
    if (rowIndex >= groupEndExclusive) {
      groupStart = rowIndex;
      groupEndExclusive = rowIndex + 1;
    }

    groupEndExclusive = Math.max(
      groupEndExclusive,
      getTableRowGroupEndExclusive(table, rowIndex),
    );
    if (rowIndex === groupEndExclusive - 1) {
      groups.push({
        startRowIndex: groupStart,
        endRowIndexExclusive: groupEndExclusive,
      });
    }
  }

  return groups;
}

export function getRepeatableHeaderRowCount(
  table: EditorTableNode,
  headerRowCount: number,
  rowGroups: Array<{ startRowIndex: number; endRowIndexExclusive: number }>,
): number {
  for (const group of rowGroups) {
    if (group.startRowIndex >= headerRowCount) {
      break;
    }
    if (group.endRowIndexExclusive > headerRowCount) {
      return 0;
    }
  }

  return headerRowCount;
}

export function getTableSegmentHeight(
  table: EditorTableNode,
  rowStartIndex: number,
  rowEndIndexExclusive: number,
  repeatedHeaderRowCount: number,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth?: number,
  measurer: ITextMeasurer = domTextMeasurer,
  defaultTabStop?: number,
  context?: LayoutProjectionContext,
): number {
  const rowIndices = [
    ...Array.from({ length: repeatedHeaderRowCount }, (_, index) => index),
    ...Array.from(
      { length: rowEndIndexExclusive - rowStartIndex },
      (_, index) => rowStartIndex + index,
    ),
  ];
  const rowHeights = rowIndices.map((rowIndex) =>
    estimateTableRowHeight(
      table.rows[rowIndex]!,
      styles,
      measurer,
      defaultTabStop,
      contentWidth,
      table,
      rowIndex,
      context,
    ),
  );
  if (rowHeights.length === 0) {
    return DEFAULT_TABLE_SEGMENT_VERTICAL_SPACING;
  }
  const effectiveTable = resolveEffectiveTableStyle(table, styles);
  const nominalTableWidth =
    contentWidth !== undefined
      ? resolveTableWidthFromStylePx(effectiveTable, contentWidth)
      : 0;
  const rowSpacings = resolveTableRowCellSpacingsPx({
    table,
    tableStyle: effectiveTable,
    tableWidthPx: nominalTableWidth,
  });
  const segmentSpacings = rowIndices.map(
    (rowIndex) => rowSpacings[rowIndex] ?? 0,
  );
  const rowOffsets = buildTableRowOffsets(rowHeights, segmentSpacings);
  return (
    resolveTableHeightFromRowOffsets(rowHeights, rowOffsets, segmentSpacings) +
    DEFAULT_TABLE_SEGMENT_VERTICAL_SPACING
  );
}

export function estimateTableBlockHeight(
  table: EditorTableNode,
  styles?: Record<string, EditorNamedStyle>,
  contentWidth?: number,
  measurer: ITextMeasurer = domTextMeasurer,
  defaultTabStop?: number,
  context?: LayoutProjectionContext,
): number {
  return getTableSegmentHeight(
    table,
    0,
    table.rows.length,
    0,
    styles,
    contentWidth,
    measurer,
    defaultTabStop,
    context,
  );
}
