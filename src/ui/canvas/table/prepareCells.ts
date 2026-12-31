import {
  resolveParagraphSpacingBefore,
  resolveParagraphSpacingAfter,
} from "@/core/model.js";
import type {
  EditorParagraphNode,
  EditorState,
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import {
  resolveEffectiveParagraphStyle,
  resolveEffectiveTableCellFormatting,
  resolveNamedParagraphStyle,
} from "@/core/model.js";
import { DEFAULT_FONT_SIZE_PX } from "@/core/units.js";
import { NO_WRAP_MEASURE_WIDTH_PX } from "@/core/layoutConstants.js";
import { projectParagraphLayout } from "@/layoutProjection/index.js";
import { resolveCachedTableCellParagraph } from "@/layoutProjection/tableCellParagraphCache.js";
import {
  createDocumentProjectionContext,
  shouldCollapseContextualSpacing,
  type LayoutProjectionContext,
} from "@/layoutProjection/paragraphPagination.js";
import {
  findClosingMarkLine,
  getHideMarkLastParagraph,
} from "@/layoutProjection/tableHideMark.js";
import {
  estimateStackedParagraphHeight,
  resolveVerticalMode,
  type VerticalRenderMode,
} from "../verticalText.js";
import type {
  buildTableCellLayout,
  TableCellLayoutEntry,
} from "@/core/tableLayout.js";
import type {
  CanvasTableBorderSpec,
  CanvasUnsupportedReason,
} from "./types.js";
import {
  resolveBorder,
  resolveCellPadding,
  parseDimensionToPx,
  fitImagesToCellWidth,
  applyFitTextScale,
} from "./tableCellGeometry.js";

const MIN_TABLE_CELL_CONTENT_WIDTH_PX = 24;
const NESTED_TABLE_PARAGRAPH_ESTIMATE_PX = 20;
const NESTED_TABLE_CELL_PADDING_ESTIMATE_PX = 8;

function firstCellParagraph(
  cell: EditorTableCellNode,
): EditorParagraphNode | undefined {
  return cell.blocks.find(
    (block): block is EditorParagraphNode => block.type === "paragraph",
  );
}

function resolveCellVerticalMode(
  cell: EditorTableCellNode,
): VerticalRenderMode {
  const direction =
    cell.style?.textDirection ??
    firstCellParagraph(cell)?.style?.textDirection ??
    null;
  return resolveVerticalMode(direction);
}

function estimateNestedTableHeight(table: EditorTableNode): number {
  return table.rows.reduce((tableHeight, row): number => {
    const rowHeight = Math.max(
      NESTED_TABLE_PARAGRAPH_ESTIMATE_PX,
      ...row.cells.map((cell): number =>
        cell.blocks.reduce((height, block): number => {
          if (block.type === "table") {
            return height + estimateNestedTableHeight(block);
          }
          return height + NESTED_TABLE_PARAGRAPH_ESTIMATE_PX;
        }, NESTED_TABLE_CELL_PADDING_ESTIMATE_PX),
      ),
    );
    return tableHeight + rowHeight;
  }, NESTED_TABLE_CELL_PADDING_ESTIMATE_PX);
}

/** Horizontal extent of a single laid-out line, from its first to last caret. */
function lineNaturalWidth(
  line: ReturnType<typeof projectParagraphLayout>["lines"][number],
): number {
  if (line.slots.length < 2) return 0;
  return line.slots[line.slots.length - 1]!.left - line.slots[0]!.left;
}

export interface PreparedCell {
  clipContent: boolean;
  rowIndex: number;
  cellIndex: number;
  cell: EditorTableCellNode;
  visualCol: number;
  colSpan: number;
  rowSpan: number;
  width: number;
  padding: { top: number; right: number; bottom: number; left: number };
  borders: {
    top: CanvasTableBorderSpec;
    right: CanvasTableBorderSpec;
    bottom: CanvasTableBorderSpec;
    left: CanvasTableBorderSpec;
    topLeftToBottomRight?: CanvasTableBorderSpec;
    topRightToBottomLeft?: CanvasTableBorderSpec;
  };
  contentWidthPx: number;
  projectedParagraphs: Array<{
    paragraph: EditorParagraphNode;
    lines: ReturnType<typeof projectParagraphLayout>["lines"];
    height: number;
    spacingBefore: number;
    spacingAfter: number;
  }>;
  contentNaturalHeightPx: number;
  /** Across-cell content height for rotated cells (`tbRl`/`btLr`). */
  rotatedAcrossHeightPx?: number;
  verticalMode: VerticalRenderMode;
}

interface RotatedCellProjection {
  projectedParagraphs: PreparedCell["projectedParagraphs"];
  acrossHeightPx: number;
  flowLengthPx: number;
  lineThicknessPx: number;
  nestedHeightPx: number;
}

function projectRotatedCellParagraphs(options: {
  cell: EditorTableCellNode;
  wrapWidth: number;
  contentWidthPx: number;
  state: EditorState;
  pageIndex: number;
  projectionContext: LayoutProjectionContext;
}): RotatedCellProjection {
  const {
    cell,
    wrapWidth,
    contentWidthPx,
    state,
    pageIndex,
    projectionContext,
  } = options;
  const hideMarkTail = getHideMarkLastParagraph(cell);
  const projectedParagraphs: PreparedCell["projectedParagraphs"] = [];
  let acrossHeightPx = 0;
  let flowLengthPx = 0;
  let lineThicknessPx = 0;
  let nestedHeightPx = 0;

  for (let blockIndex = 0; blockIndex < cell.blocks.length; blockIndex += 1) {
    const original = cell.blocks[blockIndex]!;
    if (original.type === "table") {
      nestedHeightPx += estimateNestedTableHeight(original);
      continue;
    }
    let paragraph = fitImagesToCellWidth(original, contentWidthPx);
    if (cell.style?.horizontalAlign) {
      const paragraphAlignment =
        paragraph.style?.align ??
        resolveNamedParagraphStyle(
          paragraph.style?.styleId,
          state.document.styles,
        ).align;
      if (!paragraphAlignment) {
        paragraph = {
          ...paragraph,
          style: {
            ...(paragraph.style ?? {}),
            align: cell.style.horizontalAlign,
          },
        };
      }
    }

    const paragraphStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      state.document.styles,
    );
    const spacingBefore = resolveParagraphSpacingBefore(paragraphStyle);
    const spacingAfter = resolveParagraphSpacingAfter(paragraphStyle);
    const isLastBlock = blockIndex === cell.blocks.length - 1;
    if (hideMarkTail?.empty === true && isLastBlock) {
      const projected = projectParagraphLayout(
        paragraph,
        pageIndex,
        undefined,
        state.document.styles,
        wrapWidth,
        undefined,
        state.document.settings?.defaultTabStop,
        projectionContext,
      );
      projectedParagraphs.push({
        paragraph,
        lines: projected.lines,
        height: 0,
        spacingBefore: 0,
        spacingAfter: 0,
      });
      continue;
    }

    const projected = projectParagraphLayout(
      paragraph,
      pageIndex,
      undefined,
      state.document.styles,
      wrapWidth,
      undefined,
      state.document.settings?.defaultTabStop,
      projectionContext,
    );
    const closingMarkLine =
      hideMarkTail && !hideMarkTail.empty && isLastBlock
        ? findClosingMarkLine(projected)
        : null;
    const linesBottom =
      projected.lines.length > 0
        ? Math.max(
            ...projected.lines.map((line): number => line.top + line.height),
          )
        : 1;
    const visibleLinesBottom = closingMarkLine
      ? closingMarkLine.top
      : linesBottom;
    const effectiveSpacingAfter = closingMarkLine ? 0 : spacingAfter;
    const paragraphHeight = Math.max(
      1,
      spacingBefore + visibleLinesBottom + effectiveSpacingAfter,
    );
    projectedParagraphs.push({
      paragraph,
      lines: projected.lines,
      height: paragraphHeight,
      spacingBefore,
      spacingAfter: effectiveSpacingAfter,
    });
    acrossHeightPx += paragraphHeight;
    const visibleLines = closingMarkLine
      ? projected.lines.slice(0, -1)
      : projected.lines;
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

  return {
    projectedParagraphs,
    acrossHeightPx,
    flowLengthPx,
    lineThicknessPx,
    nestedHeightPx,
  };
}

export function prepareCells(options: {
  table: EditorTableNode;
  sourceTable: EditorTableNode;
  tableEntries: ReturnType<typeof buildTableCellLayout>;
  columnOffsets: number[];
  rowColumnOffsets?: number[][];
  rowSpacingsPx?: number[];
  cellSpacingPx: number;
  visualColumnCount: number;
  effectiveRowStyles: EditorTableNode["rows"][number]["style"][];
  state: EditorState;
  pageIndex: number;
}): { prepared: PreparedCell[]; unsupported: CanvasUnsupportedReason[] } {
  const {
    table,
    sourceTable,
    tableEntries,
    columnOffsets,
    rowColumnOffsets,
    rowSpacingsPx,
    cellSpacingPx,
    visualColumnCount,
    effectiveRowStyles,
    state,
    pageIndex,
  } = options;

  const unsupported: CanvasUnsupportedReason[] = [];
  const projectionContext = createDocumentProjectionContext(
    state.document.settings,
  );
  const cellEntriesByKey = new Map(
    tableEntries.map(
      (entry): readonly [`${number}:${number}`, TableCellLayoutEntry] =>
        [`${entry.rowIndex}:${entry.cellIndex}`, entry] as const,
    ),
  );
  const prepared: PreparedCell[] = [];

  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
    const row = table.rows[rowIndex]!;
    if (effectiveRowStyles[rowIndex]?.hidden) continue;
    if (effectiveRowStyles[rowIndex]?.revision?.type === "delete") continue;

    for (let cellIndex = 0; cellIndex < row.cells.length; cellIndex += 1) {
      const sourceCell = row.cells[cellIndex]!;
      if (sourceCell.style?.revision?.type === "delete") continue;

      const entry = cellEntriesByKey.get(`${rowIndex}:${cellIndex}`);
      if (!entry) continue;

      const formatting = resolveEffectiveTableCellFormatting({
        table: sourceTable,
        rowIndex,
        cellIndex,
        visualColumnIndex: entry.visualColumnIndex,
        columnCount: visualColumnCount,
        styles: state.document.styles,
      });
      const cell: EditorTableCellNode = {
        ...sourceCell,
        style: formatting.cellStyle,
        blocks: sourceCell.blocks.map((block) =>
          block.type === "paragraph"
            ? resolveCachedTableCellParagraph(
                block,
                formatting,
                state.document.styles,
              )
            : block,
        ),
      };
      const effectiveRow = formatting.rowStyle;
      const rowSpan = Math.max(1, cell.rowSpan ?? 1);
      // Row spans, vertical merges and nested tables are laid out and
      // hit-tested by this pipeline, so they are not reported as unsupported.

      const visualCol = entry.visualColumnIndex;
      const colSpan = Math.max(1, entry.colSpan);
      const rowColumnOffsetsForRow =
        rowColumnOffsets?.[rowIndex] ?? columnOffsets;
      const rowSpacing = rowSpacingsPx?.[rowIndex] ?? cellSpacingPx;
      const width = Math.max(
        1,
        (rowColumnOffsetsForRow[visualCol + colSpan] ?? 0) -
          (rowColumnOffsetsForRow[visualCol] ?? 0) -
          rowSpacing,
      );

      const padding = resolveCellPadding(cell);
      const logicalLeft = table.style?.bidiVisual
        ? cell.style?.borderEnd
        : cell.style?.borderStart;
      const logicalRight = table.style?.bidiVisual
        ? cell.style?.borderStart
        : cell.style?.borderEnd;
      const borders = {
        top: resolveBorder(cell.style?.borderTop),
        right: resolveBorder(cell.style?.borderRight ?? logicalRight),
        bottom: resolveBorder(cell.style?.borderBottom),
        left: resolveBorder(cell.style?.borderLeft ?? logicalLeft),
        ...(cell.style?.borderTopLeftToBottomRight
          ? {
              topLeftToBottomRight: resolveBorder(
                cell.style.borderTopLeftToBottomRight,
              ),
            }
          : {}),
        ...(cell.style?.borderTopRightToBottomLeft
          ? {
              topRightToBottomLeft: resolveBorder(
                cell.style.borderTopRightToBottomLeft,
              ),
            }
          : {}),
      };

      const contentWidthPx = Math.max(
        MIN_TABLE_CELL_CONTENT_WIDTH_PX,
        width -
          borders.left.width -
          borders.right.width -
          padding.left -
          padding.right,
      );

      const verticalMode = resolveCellVerticalMode(cell);
      const isRotated =
        verticalMode === "rotate-cw" || verticalMode === "rotate-ccw";
      const isStacked = verticalMode === "stack";
      const isFitText = !!cell.style?.fitText && !isRotated && !isStacked;

      const explicitRowHeightPx = parseDimensionToPx(effectiveRow.height);
      const hasExplicitRowHeight =
        explicitRowHeightPx !== null && explicitRowHeightPx > 0;
      const hideMarkTail = getHideMarkLastParagraph(cell);
      const wrapWidth = cell.style?.noWrap
        ? NO_WRAP_MEASURE_WIDTH_PX
        : contentWidthPx;

      let projectedParagraphs: PreparedCell["projectedParagraphs"];
      let contentNaturalHeightPx = 0;
      let rotatedAcrossHeightPx: number | undefined;

      if (isRotated) {
        const explicitContentHeight = hasExplicitRowHeight
          ? Math.max(
              MIN_TABLE_CELL_CONTENT_WIDTH_PX,
              explicitRowHeightPx -
                borders.top.width -
                borders.bottom.width -
                padding.top -
                padding.bottom,
            )
          : NO_WRAP_MEASURE_WIDTH_PX;
        const first = projectRotatedCellParagraphs({
          cell,
          wrapWidth: explicitContentHeight,
          contentWidthPx,
          state,
          pageIndex,
          projectionContext,
        });
        const isExactRowHeight =
          effectiveRow.heightRule === "exact" && hasExplicitRowHeight;
        let chosen = first;
        if (!hasExplicitRowHeight) {
          contentNaturalHeightPx =
            Math.max(first.lineThicknessPx, first.flowLengthPx) +
            first.nestedHeightPx;
        } else if (isExactRowHeight) {
          contentNaturalHeightPx = first.lineThicknessPx + first.nestedHeightPx;
        } else if (first.acrossHeightPx <= contentWidthPx + 0.01) {
          contentNaturalHeightPx = first.lineThicknessPx + first.nestedHeightPx;
        } else {
          chosen = projectRotatedCellParagraphs({
            cell,
            wrapWidth: NO_WRAP_MEASURE_WIDTH_PX,
            contentWidthPx,
            state,
            pageIndex,
            projectionContext,
          });
          contentNaturalHeightPx = chosen.flowLengthPx + chosen.nestedHeightPx;
        }
        projectedParagraphs = chosen.projectedParagraphs;
        rotatedAcrossHeightPx = chosen.acrossHeightPx;
      } else {
        projectedParagraphs = [];
        for (
          let blockIndex = 0;
          blockIndex < cell.blocks.length;
          blockIndex += 1
        ) {
          const original = cell.blocks[blockIndex]!;
          if (original.type === "table") {
            contentNaturalHeightPx += estimateNestedTableHeight(original);
            continue;
          }
          let paragraph = fitImagesToCellWidth(original, contentWidthPx);

          // Cell alignment is a fallback for every paragraph in the cell. An
          // explicit paragraph or named paragraph style alignment keeps priority.
          if (cell.style?.horizontalAlign) {
            const paragraphAlignment =
              paragraph.style?.align ??
              resolveNamedParagraphStyle(
                paragraph.style?.styleId,
                state.document.styles,
              ).align;
            if (!paragraphAlignment) {
              paragraph = {
                ...paragraph,
                style: {
                  ...(paragraph.style ?? {}),
                  align: cell.style.horizontalAlign,
                },
              };
            }
          }

          if (isFitText) {
            const noWrapProjected = projectParagraphLayout(
              paragraph,
              pageIndex,
              undefined,
              state.document.styles,
              NO_WRAP_MEASURE_WIDTH_PX,
              undefined,
              state.document.settings?.defaultTabStop,
              projectionContext,
            );
            const naturalWidth =
              noWrapProjected.lines.length > 0
                ? lineNaturalWidth(noWrapProjected.lines[0]!)
                : 0;
            if (naturalWidth > 0 && contentWidthPx > 0) {
              const scalePercent = Math.max(
                1,
                Math.min(600, (contentWidthPx / naturalWidth) * 100),
              );
              paragraph = applyFitTextScale(paragraph, scalePercent);
            }
          }

          const paragraphStyle = resolveEffectiveParagraphStyle(
            paragraph.style,
            state.document.styles,
          );
          const spacingBefore = resolveParagraphSpacingBefore(paragraphStyle);
          const spacingAfter = resolveParagraphSpacingAfter(paragraphStyle);
          const isLastBlock = blockIndex === cell.blocks.length - 1;
          const hiddenEmptyLastParagraph =
            hideMarkTail?.empty === true && isLastBlock;

          if (isStacked) {
            if (hiddenEmptyLastParagraph) {
              projectedParagraphs.push({
                paragraph,
                lines: [],
                height: 0,
                spacingBefore: 0,
                spacingAfter: 0,
              });
              continue;
            }
            const stackLength = estimateStackedParagraphHeight(
              paragraph,
              state,
            );
            projectedParagraphs.push({
              paragraph,
              lines: [],
              height: stackLength,
              spacingBefore,
              spacingAfter,
            });
            const paragraphStyleSize =
              paragraph.runs[0]?.styles?.fontSize ?? DEFAULT_FONT_SIZE_PX;
            contentNaturalHeightPx = Math.max(
              contentNaturalHeightPx,
              hasExplicitRowHeight ? paragraphStyleSize * 1.25 : stackLength,
            );
            continue;
          }

          const projected = projectParagraphLayout(
            paragraph,
            pageIndex,
            undefined,
            state.document.styles,
            wrapWidth,
            undefined,
            state.document.settings?.defaultTabStop,
            projectionContext,
          );
          if (hiddenEmptyLastParagraph) {
            projectedParagraphs.push({
              paragraph,
              lines: projected.lines,
              height: 0,
              spacingBefore: 0,
              spacingAfter: 0,
            });
            continue;
          }
          const closingMarkLine =
            hideMarkTail && !hideMarkTail.empty && isLastBlock
              ? findClosingMarkLine(projected)
              : null;
          const linesBottom =
            projected.lines.length > 0
              ? Math.max(
                  ...projected.lines.map(
                    (line): number => line.top + line.height,
                  ),
                )
              : 1;
          const visibleLinesBottom = closingMarkLine
            ? closingMarkLine.top
            : linesBottom;
          const effectiveSpacingAfter = closingMarkLine ? 0 : spacingAfter;
          let effectiveSpacingBefore = spacingBefore;
          if (projectedParagraphs.length > 0) {
            const previous =
              projectedParagraphs[projectedParagraphs.length - 1]!;
            if (
              !projectionContext.allowSpaceOfSameStyleInTable &&
              shouldCollapseContextualSpacing(
                previous.paragraph,
                paragraph,
                state.document.styles,
              )
            ) {
              const removedAfter = previous.spacingAfter;
              previous.height = Math.max(1, previous.height - removedAfter);
              previous.spacingAfter = 0;
              contentNaturalHeightPx = Math.max(
                0,
                contentNaturalHeightPx - removedAfter,
              );
              effectiveSpacingBefore = 0;
            } else if (!projectionContext.sumParagraphSpacing) {
              const collapsed = Math.min(previous.spacingAfter, spacingBefore);
              if (collapsed > 0) {
                if (previous.spacingAfter >= spacingBefore) {
                  effectiveSpacingBefore = 0;
                } else {
                  const previousHeight = previous.height;
                  previous.height = Math.max(1, previous.height - collapsed);
                  contentNaturalHeightPx = Math.max(
                    0,
                    contentNaturalHeightPx - (previousHeight - previous.height),
                  );
                }
              }
            }
          }
          const paragraphHeight = Math.max(
            1,
            effectiveSpacingBefore + visibleLinesBottom + effectiveSpacingAfter,
          );
          projectedParagraphs.push({
            paragraph,
            lines: projected.lines,
            height: paragraphHeight,
            spacingBefore: effectiveSpacingBefore,
            spacingAfter: effectiveSpacingAfter,
          });
          contentNaturalHeightPx += paragraphHeight;
        }
      }

      prepared.push({
        clipContent:
          effectiveRow.heightRule === "exact" && hasExplicitRowHeight,
        rowIndex,
        cellIndex,
        cell,
        visualCol,
        colSpan,
        rowSpan,
        width,
        padding,
        borders,
        contentWidthPx,
        projectedParagraphs,
        contentNaturalHeightPx,
        ...(rotatedAcrossHeightPx !== undefined
          ? { rotatedAcrossHeightPx }
          : {}),
        verticalMode,
      });
    }
  }

  return { prepared, unsupported };
}
