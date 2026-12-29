import type {
  EditorNamedStyle,
  EditorTableNode,
  EditorTableRowNode,
  TableCellBlockPosition,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import {
  EMPTY_PROJECTION_CONTEXT,
  applyWidowOrphanControl,
  getEffectiveParagraphStyle,
  projectParagraphLayout,
  type LayoutProjectionContext,
} from "./paragraphPagination.js";
import { getParagraphTextLength, sliceCellBlocks } from "@/core/tableLayout.js";
import {
  estimateTableRowHeight,
  resolveCellMeasurement,
} from "./tablePagination.js";
import {
  findClosingMarkLine,
  getHideMarkLastParagraph,
} from "./tableHideMark.js";

// Table-row slicing for pagination: splitting a table row's cell content at a
// page boundary and estimating slice heights. Extracted from blocksPagination
// (S2 hotspot decomposition); blocksPagination imports the entry helpers.

export function normalizeCellStartPositions(
  row: EditorTableRowNode,
  starts: TableCellBlockPosition[] | undefined,
  legacyStarts: number[] | undefined,
): TableCellBlockPosition[] {
  return row.cells.map(
    (_, cellIdx): { blockIndex: number; offset: number | undefined } => ({
      blockIndex: starts?.[cellIdx]?.blockIndex ?? legacyStarts?.[cellIdx] ?? 0,
      offset: starts?.[cellIdx]?.offset,
    }),
  );
}

export function positionsToBlockIndexes(
  positions: TableCellBlockPosition[] | undefined,
): number[] | undefined {
  return positions?.map((position): number => position.blockIndex);
}

export function hasPartialPositions(
  positions: TableCellBlockPosition[] | undefined,
): boolean {
  return (
    positions?.some((position): boolean => (position.offset ?? 0) > 0) ?? false
  );
}

export function buildRowSliceFromPositions(
  row: EditorTableRowNode,
  starts: TableCellBlockPosition[],
  ends: TableCellBlockPosition[],
): EditorTableRowNode {
  return {
    ...row,
    cells: row.cells.map((cell, cellIdx) => ({
      ...cell,
      blocks: sliceCellBlocks(
        cell,
        starts[cellIdx]?.blockIndex ?? 0,
        starts[cellIdx],
        ends[cellIdx]?.blockIndex ?? cell.blocks.length,
        ends[cellIdx],
      ),
    })),
  };
}

function estimateSingleCellRowSliceHeight(
  row: EditorTableRowNode,
  cellIndex: number,
  start: TableCellBlockPosition,
  end: TableCellBlockPosition,
  styles: Record<string, EditorNamedStyle> | undefined,
  measurer: ITextMeasurer,
  defaultTabStop: number | undefined,
  contentWidth: number | undefined,
  table: EditorTableNode,
  rowIndex: number,
  context: LayoutProjectionContext,
): number {
  const starts = row.cells.map((_, idx): TableCellBlockPosition =>
    idx === cellIndex ? start : { blockIndex: 0 },
  );
  const ends = row.cells.map((cell, idx): TableCellBlockPosition =>
    idx === cellIndex ? end : { blockIndex: 0 },
  );
  return estimateTableRowHeight(
    buildRowSliceFromPositions(row, starts, ends),
    styles,
    measurer,
    defaultTabStop,
    contentWidth,
    table,
    rowIndex,
    context,
  );
}

export function findCellSplitEndPosition(
  row: EditorTableRowNode,
  cellIndex: number,
  start: TableCellBlockPosition,
  availableHeight: number,
  styles: Record<string, EditorNamedStyle> | undefined,
  measurer: ITextMeasurer,
  defaultTabStop: number | undefined,
  contentWidth: number | undefined,
  table: EditorTableNode,
  rowIndex: number,
  projectionContext: LayoutProjectionContext = EMPTY_PROJECTION_CONTEXT,
  canMoveParagraph = false,
): TableCellBlockPosition {
  const cell = row.cells[cellIndex];
  if (!cell) return start;
  const limit = cell.blocks.length;
  let best = start;

  for (
    let blockIndex = start.blockIndex + 1;
    blockIndex <= limit;
    blockIndex += 1
  ) {
    const end = { blockIndex };
    const height = estimateSingleCellRowSliceHeight(
      row,
      cellIndex,
      start,
      end,
      styles,
      measurer,
      defaultTabStop,
      contentWidth,
      table,
      rowIndex,
      projectionContext,
    );
    if (height <= availableHeight) {
      best = end;
    } else {
      break;
    }
  }

  if (best.blockIndex === limit) return best;
  // Never leave a keep-with-next chain at the bottom of a cell when
  // it can move to the next page with its following paragraph.
  let chainStart = best.blockIndex;
  while (chainStart > start.blockIndex) {
    const previous = cell.blocks[chainStart - 1]!;
    if (
      previous.type !== "paragraph" ||
      !getEffectiveParagraphStyle(previous, styles).keepWithNext
    )
      break;
    chainStart--;
  }
  if (
    chainStart < best.blockIndex &&
    (canMoveParagraph || chainStart > start.blockIndex)
  )
    return chainStart === start.blockIndex ? start : { blockIndex: chainStart };
  const canDefer = canMoveParagraph || best.blockIndex > start.blockIndex;
  const measurement = resolveCellMeasurement(
    cell,
    cellIndex,
    styles,
    contentWidth,
    table,
    rowIndex,
  );
  const paragraph = measurement.cell.blocks[best.blockIndex];
  if (!paragraph || paragraph.type === "table") return best;
  if (
    canDefer &&
    getEffectiveParagraphStyle(paragraph, styles).keepLinesTogether
  )
    return best;
  const paragraphLength = getParagraphTextLength(paragraph);
  const startOffset =
    best.blockIndex === start.blockIndex ? (start.offset ?? 0) : 0;
  const layout = projectParagraphLayout(
    paragraph,
    undefined,
    undefined,
    styles,
    measurement.paragraphContentWidth,
    measurer,
    defaultTabStop,
    projectionContext,
  );
  const splitBlockIndex = best.blockIndex;
  const hideMarkTail = getHideMarkLastParagraph(measurement.cell);
  const closingMarkLine =
    hideMarkTail &&
    !hideMarkTail.empty &&
    splitBlockIndex === hideMarkTail.blockIndex
      ? findClosingMarkLine(layout)
      : null;
  // A hidden end-of-cell mark line after a closing break takes no room above
  // a split, and is not a trailing line for widow control.
  const controlLines = closingMarkLine
    ? layout.lines.slice(0, -1)
    : layout.lines;
  // A hard break belongs to the preceding line. Leaving it in the
  // continuation would create a spurious blank line on the next page.
  const offsets = controlLines.map(
    (line) => line.endOffset + (layout.text[line.endOffset] === "\n" ? 1 : 0),
  );
  const firstLine = offsets.findIndex((offset) => offset > startOffset);
  let endLine = firstLine;
  for (const offset of offsets) {
    if (offset <= startOffset || offset >= paragraphLength) {
      continue;
    }
    const end = { blockIndex: splitBlockIndex, offset };
    const height = estimateSingleCellRowSliceHeight(
      row,
      cellIndex,
      start,
      end,
      styles,
      measurer,
      defaultTabStop,
      contentWidth,
      table,
      rowIndex,
      projectionContext,
    );
    if (height > availableHeight) break;
    endLine++;
  }
  if (endLine <= firstLine) return best;
  const adjusted = applyWidowOrphanControl(
    paragraph,
    controlLines,
    firstLine,
    endLine,
    styles,
    true,
    true,
    canDefer,
  );
  if (adjusted.endLineIndexExclusive <= firstLine) return best;
  return {
    blockIndex: splitBlockIndex,
    offset: offsets[adjusted.endLineIndexExclusive - 1],
  };
}

export function canSplitTableRow(
  row: EditorTableRowNode | undefined,
  oversized = false,
): boolean {
  if (
    !row ||
    row.isHeader ||
    (row.style?.cantSplit === true && !oversized) ||
    row.style?.heightRule === "exact"
  ) {
    return false;
  }
  return row.cells.some((cell): boolean => {
    if (cell.vMerge || (cell.rowSpan ?? 1) > 1) return false;
    if (cell.style?.textDirection) return false;
    return cell.blocks.some((block): boolean => {
      if (block.type === "table") return false;
      if (block.style?.textDirection) return false;
      return getParagraphTextLength(block) > 0;
    });
  });
}

export function positionsProgressed(
  starts: TableCellBlockPosition[],
  ends: TableCellBlockPosition[],
): boolean {
  return ends.some((end, index): boolean => {
    const start = starts[index] ?? { blockIndex: 0 };
    return (
      end.blockIndex > start.blockIndex ||
      (end.blockIndex === start.blockIndex &&
        (end.offset ?? 0) > (start.offset ?? 0))
    );
  });
}

export function positionsFinishedRow(
  row: EditorTableRowNode,
  ends: TableCellBlockPosition[],
): boolean {
  return row.cells.every(
    (cell, cellIdx): boolean =>
      (ends[cellIdx]?.blockIndex ?? 0) >= cell.blocks.length,
  );
}
