import type {
  EditorDocument,
  EditorLayoutBlock,
  EditorPageSettings,
  EditorState,
} from "@/core/model.js";
import { buildSegmentTable } from "@/core/tableLayout.js";
import {
  buildCanvasTableLayout,
  type CanvasTableBorderSpec,
  type CanvasTableCellLayoutEntry,
} from "@/ui/canvas/CanvasTableLayout.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { pxToPt } from "@/export/pdf/units.js";
import { borderDashArray } from "./borderDash.js";
import { drawParagraph } from "./drawParagraph.js";
import { drawFloatingObjectsForParagraph } from "./drawFloatingObjects.js";
import type { BlockDrawers } from "./blockDrawers.js";

function drawCellEdge(
  writer: OasisPdfWriter,
  pageIndex: number,
  border: CanvasTableBorderSpec,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  if (border.type === "none" || border.width <= 0) {
    return;
  }
  writer.drawLine(pageIndex, {
    x1: pxToPt(x1),
    y1: pxToPt(y1),
    x2: pxToPt(x2),
    y2: pxToPt(y2),
    stroke: border.color,
    lineWidth: pxToPt(border.width),
    dashArray: borderDashArray(border.type),
  });
}

function drawCellBorders(
  writer: OasisPdfWriter,
  pageIndex: number,
  cell: CanvasTableCellLayoutEntry,
  originX: number,
  originY: number,
): void {
  const left = originX + cell.left;
  const top = originY + cell.top;
  const right = left + cell.width;
  const bottom = top + cell.height;
  drawCellEdge(writer, pageIndex, cell.borders.top, left, top, right, top);
  drawCellEdge(
    writer,
    pageIndex,
    cell.borders.right,
    right,
    top,
    right,
    bottom,
  );
  drawCellEdge(
    writer,
    pageIndex,
    cell.borders.bottom,
    left,
    bottom,
    right,
    bottom,
  );
  drawCellEdge(writer, pageIndex, cell.borders.left, left, top, left, bottom);
  if (cell.borders.topLeftToBottomRight) {
    drawCellEdge(
      writer,
      pageIndex,
      cell.borders.topLeftToBottomRight,
      left,
      top,
      right,
      bottom,
    );
  }
  if (cell.borders.topRightToBottomLeft) {
    drawCellEdge(
      writer,
      pageIndex,
      cell.borders.topRightToBottomLeft,
      right,
      top,
      left,
      bottom,
    );
  }
}

export async function drawTableBlock(
  writer: OasisPdfWriter,
  pageIndex: number,
  block: EditorLayoutBlock,
  document: EditorDocument,
  originX: number,
  originY: number,
  contentWidth: number,
  fontRegistry: PdfFontRegistry,
  listOrdinals: Map<string, string>,
  drawers: BlockDrawers,
  pageSettings?: EditorPageSettings,
): Promise<void> {
  if (block.sourceBlock.type !== "table") {
    return;
  }
  const sourceTable = block.sourceBlock;
  const segmentTable = block.tableSegment
    ? buildSegmentTable(sourceTable, block.tableSegment)
    : sourceTable;
  if (segmentTable.rows.length === 0) {
    return;
  }

  // buildCanvasTableLayout only reads `state.document.styles`, so a minimal
  // stub is sufficient.
  const stateStub = { document } as EditorState;
  const tableLayout = buildCanvasTableLayout({
    table: segmentTable,
    state: stateStub,
    pageIndex: 0,
    originX: 0,
    originY: 0,
    contentWidth,
    estimatedHeight: block.estimatedHeight,
  });

  // 1. Shading first so borders render on top.
  for (const cell of tableLayout.cells) {
    if (!cell.shading) continue;
    writer.drawRect(pageIndex, {
      x: pxToPt(originX + cell.left),
      y: pxToPt(originY + cell.top),
      width: pxToPt(cell.width),
      height: pxToPt(cell.height),
      fill: cell.shading,
    });
  }

  // 2. Borders.
  for (const cell of tableLayout.cells) {
    drawCellBorders(writer, pageIndex, cell, originX, originY);
    if (cell.revision) {
      const color =
        cell.revision.type === "insert"
          ? "#059669"
          : cell.revision.type === "delete"
            ? "#dc2626"
            : "#d97706";
      writer.drawRect(pageIndex, {
        x: pxToPt(originX + cell.left + 1),
        y: pxToPt(originY + cell.top + 1),
        width: pxToPt(Math.max(0, cell.width - 2)),
        height: pxToPt(Math.max(0, cell.height - 2)),
        stroke: color,
        lineWidth: pxToPt(2),
      });
    }
  }

  // 3. Cell content.
  for (const cell of tableLayout.cells) {
    if (cell.clipContent) {
      writer.saveGraphicsState(pageIndex);
      writer.clipRect(
        pageIndex,
        pxToPt(originX + cell.left),
        pxToPt(originY + cell.top),
        pxToPt(cell.width),
        pxToPt(cell.height),
      );
    }
    for (const paragraphLayout of cell.paragraphs) {
      if (pageSettings) {
        await drawFloatingObjectsForParagraph({
          writer,
          document,
          fontRegistry,
          pageIndex,
          lines: paragraphLayout.lines,
          pageSettings,
          contentLeft: originX + paragraphLayout.originX,
          contentTop: originY + paragraphLayout.originY,
          contentWidth: paragraphLayout.width,
          paragraphTop: originY + paragraphLayout.originY,
          drawers,
          layer: "behind",
          cellBounds: {
            left: originX + cell.left,
            right: originX + cell.left + cell.width,
          },
        });
      }
      await drawParagraph(
        writer,
        pageIndex,
        paragraphLayout.paragraph,
        paragraphLayout.lines,
        document,
        originX + paragraphLayout.originX,
        originY + paragraphLayout.originY,
        fontRegistry,
        listOrdinals,
        drawers,
      );
      if (pageSettings) {
        await drawFloatingObjectsForParagraph({
          writer,
          document,
          fontRegistry,
          pageIndex,
          lines: paragraphLayout.lines,
          pageSettings,
          contentLeft: originX + paragraphLayout.originX,
          contentTop: originY + paragraphLayout.originY,
          contentWidth: paragraphLayout.width,
          paragraphTop: originY + paragraphLayout.originY,
          drawers,
          layer: "front",
          cellBounds: {
            left: originX + cell.left,
            right: originX + cell.left + cell.width,
          },
        });
      }
    }
    if (cell.clipContent) writer.restoreGraphicsState(pageIndex);
  }
}
