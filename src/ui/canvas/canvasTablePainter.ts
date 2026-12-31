import type {
  EditorLayoutBlock,
  EditorPageSettings,
  EditorState,
  EditorTableNode,
} from "@/core/model.js";
import { buildSegmentTable } from "@/core/tableLayout.js";
import {
  buildCanvasTableLayout,
  type CanvasTableCellLayoutEntry,
} from "./CanvasTableLayout.js";
import { CANVAS_DASH_DASHED, drawBorderBox } from "./canvasBorders.js";
import { drawParagraph } from "./canvasParagraphPainter.js";
import { drawStackedParagraph, withRotatedBox } from "./verticalText.js";
import type { CanvasBlockPainters } from "./canvasBlockPainters.js";
import { drawFloatingObjectsForParagraph } from "./canvasFloatingObjects.js";

/**
 * Paint a cell whose text flows vertically: rotated (90° cw/ccw) content reuses
 * the horizontal line layout under a canvas transform, while stacked content is
 * painted glyph-by-glyph.
 */
function drawVerticalCell(
  ctx: CanvasRenderingContext2D,
  cell: CanvasTableCellLayoutEntry,
  state: EditorState,
  pageIndex: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
): void {
  const box = {
    x: cell.contentLeft,
    y: cell.contentTop,
    width: cell.contentWidth,
    height: cell.contentHeight,
  };

  if (cell.verticalMode === "stack") {
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    let columnRight = box.x + box.width;
    for (const paragraphLayout of cell.paragraphs) {
      columnRight = drawStackedParagraph(
        ctx,
        paragraphLayout.paragraph,
        state,
        box,
        columnRight,
      );
    }
    ctx.restore();
    return;
  }

  withRotatedBox(
    ctx,
    box,
    cell.verticalMode as "rotate-cw" | "rotate-ccw",
    (): void => {
      let cursorY = cell.rotatedAcrossOffset ?? 0;
      for (const paragraphLayout of cell.paragraphs) {
        drawParagraph(
          ctx,
          paragraphLayout.paragraph,
          paragraphLayout.lines,
          state,
          0,
          cursorY,
          onUpdate,
          painters,
          pageIndex,
        );
        cursorY += Math.max(0, paragraphLayout.height);
      }
    },
  );
}

export function drawTable(
  ctx: CanvasRenderingContext2D,
  table: EditorTableNode,
  tableSegment: EditorLayoutBlock["tableSegment"] | undefined,
  state: EditorState,
  originX: number,
  originY: number,
  contentWidth: number,
  estimatedHeight: number,
  pageIndex: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
  pageSettings?: EditorPageSettings,
): void {
  const segmentTable = tableSegment
    ? buildSegmentTable(table, tableSegment)
    : table;
  const tableLayout = buildCanvasTableLayout({
    table: segmentTable,
    state,
    pageIndex,
    originX,
    originY,
    contentWidth,
    estimatedHeight,
  });
  for (const cell of tableLayout.cells) {
    if (cell.shading) {
      ctx.fillStyle = cell.shading;
      ctx.fillRect(cell.left, cell.top, cell.width, cell.height);
    }
    drawBorderBox(
      ctx,
      cell.left,
      cell.top,
      cell.width,
      cell.height,
      cell.borders,
    );
    if (cell.revision) {
      const color =
        cell.revision.type === "insert"
          ? "#059669"
          : cell.revision.type === "delete"
            ? "#dc2626"
            : "#d97706";
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(CANVAS_DASH_DASHED);
      ctx.strokeRect(
        cell.left + 1,
        cell.top + 1,
        cell.width - 2,
        cell.height - 2,
      );
      ctx.restore();
    }
    if (cell.clipContent) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cell.left, cell.top, cell.width, cell.height);
      ctx.clip();
    }
    if (cell.verticalMode === "horizontal") {
      const cellBounds = {
        left: cell.left,
        right: cell.left + cell.width,
      };
      for (const paragraphLayout of cell.paragraphs) {
        if (pageSettings) {
          drawFloatingObjectsForParagraph({
            ctx,
            paragraphLines: paragraphLayout.lines,
            state,
            pageSettings,
            contentLeft: paragraphLayout.originX,
            contentTop: paragraphLayout.originY,
            contentWidth: paragraphLayout.width,
            paragraphTop: paragraphLayout.originY,
            pageIndex,
            onUpdate,
            layer: "behind",
            painters,
            cellBounds,
          });
        }
        drawParagraph(
          ctx,
          paragraphLayout.paragraph,
          paragraphLayout.lines,
          state,
          paragraphLayout.originX,
          paragraphLayout.originY,
          onUpdate,
          painters,
          pageIndex,
        );
        if (pageSettings) {
          drawFloatingObjectsForParagraph({
            ctx,
            paragraphLines: paragraphLayout.lines,
            state,
            pageSettings,
            contentLeft: paragraphLayout.originX,
            contentTop: paragraphLayout.originY,
            contentWidth: paragraphLayout.width,
            paragraphTop: paragraphLayout.originY,
            pageIndex,
            onUpdate,
            layer: "front",
            painters,
            cellBounds,
          });
        }
      }
    } else {
      drawVerticalCell(ctx, cell, state, pageIndex, onUpdate, painters);
    }
    if (cell.clipContent) ctx.restore();
  }
  const viteEnv =
    (import.meta as { env?: Record<string, string | boolean | undefined> })
      .env ?? {};
  if (tableLayout.unsupported.length > 0 && viteEnv.DEV) {
    // eslint-disable-next-line no-console
    console.warn("[oasis-editor] canvas table unsupported features", {
      tableId: table.id,
      reasons: tableLayout.unsupported,
    });
  }
}
