import type {
  EditorDocument,
  EditorLayoutBlock,
  EditorPageSettings,
} from "@/core/model.js";
import { resolveParagraphStyleForPage } from "@/core/geometry/indentation.js";
import { assertNever } from "@/core/assertNever.js";
import {
  getParagraphBorderInsets,
  paragraphBetweenBorderMatches,
} from "@/layoutProjection/index.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { drawParagraph, drawParagraphDecorations } from "./drawParagraph.js";
import { drawTableBlock } from "./drawTable.js";
import { drawFloatingObjectsForParagraph } from "./drawFloatingObjects.js";
import { resolveCanvasTableWidth } from "@/ui/canvas/CanvasTableLayout.js";
import { collectBlockListChartPaint } from "@/layoutProjection/floatingNativeCharts.js";
import { drawNativeChartSceneToPdf } from "./drawNativeChart.js";
import { resolveFloatingTableRect } from "@/layoutProjection/floatingObjects.js";
import { pxToPt } from "@/export/pdf/units.js";
import { borderDashArray } from "./borderDash.js";
import type { BlockDrawers } from "./blockDrawers.js";

/**
 * The concrete block drawers threaded through the PDF draw pipeline so text-box
 * content can recurse into paragraphs/tables without those modules importing
 * each other. `drawBlockList` is the orchestrator that owns this wiring.
 */
const blockDrawers: BlockDrawers = { drawParagraph, drawTableBlock };

export async function drawBlockList(
  writer: OasisPdfWriter,
  pageIndex: number,
  blocks: EditorLayoutBlock[] | undefined,
  document: EditorDocument,
  originX: number,
  originY: number,
  contentWidth: number,
  fontRegistry: PdfFontRegistry,
  listOrdinals: Map<string, string>,
  pageSettings?: EditorPageSettings,
  onParagraphDrawn?: (paragraphId: string, topPx: number) => void,
  paintCharts = true,
): Promise<void> {
  if (!blocks || blocks.length === 0) {
    return;
  }

  const chartLayers =
    pageSettings && paintCharts
      ? collectBlockListChartPaint(
          blocks,
          document,
          originX,
          originY,
          pageIndex,
        )
      : undefined;
  for (const { entry, scene } of chartLayers?.behind ?? []) {
    drawNativeChartSceneToPdf(
      writer,
      fontRegistry,
      pageIndex,
      scene,
      entry.object.bounds.left,
      entry.object.bounds.top,
    );
  }
  const contentTop = originY;
  let cursorY = originY;
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex]!;
    switch (block.sourceBlock.type) {
      case "paragraph": {
        if (!block.layout) {
          break;
        }
        const frame = block.paragraphFrame;
        const paragraphLeft = originX + (frame?.x ?? 0);
        const paragraphWidth = frame?.width ?? contentWidth;
        if (frame?.clip) {
          writer.saveGraphicsState(pageIndex);
          writer.clipRect(
            pageIndex,
            pxToPt(paragraphLeft),
            pxToPt(originY + frame.y),
            pxToPt(frame.width),
            pxToPt(frame.height),
          );
        }
        const paragraphStyle = resolveParagraphStyleForPage(
          block.sourceBlock,
          document.styles,
          pageIndex,
        );
        const spacingBefore =
          block.appliedSpacingBefore ??
          (block.layout.startOffset === 0 &&
          (cursorY > originY ||
            block.layout.fragments.some((f) => f.floatingChart))
            ? (paragraphStyle.spacingBefore ?? 0)
            : 0);
        const boxTop = (frame ? originY + frame.y : cursorY) + spacingBefore;
        onParagraphDrawn?.(block.sourceBlock.id, boxTop);
        const textTop = boxTop + getParagraphBorderInsets(paragraphStyle).top;
        drawParagraphDecorations(
          writer,
          pageIndex,
          paragraphStyle,
          block.layout.lines,
          paragraphLeft,
          boxTop,
          paragraphWidth,
        );
        if (pageSettings) {
          await drawFloatingObjectsForParagraph({
            writer,
            document,
            fontRegistry,
            pageIndex,
            lines: block.layout.lines,
            pageSettings,
            contentLeft: paragraphLeft,
            contentTop,
            contentWidth: paragraphWidth,
            paragraphTop: textTop,
            drawers: blockDrawers,
            layer: "behind",
          });
        }
        await drawParagraph(
          writer,
          pageIndex,
          block.sourceBlock,
          block.layout.lines,
          document,
          paragraphLeft,
          textTop,
          fontRegistry,
          listOrdinals,
          blockDrawers,
        );
        if (pageSettings) {
          await drawFloatingObjectsForParagraph({
            writer,
            document,
            fontRegistry,
            pageIndex,
            lines: block.layout.lines,
            pageSettings,
            contentLeft: paragraphLeft,
            contentTop,
            contentWidth: paragraphWidth,
            paragraphTop: textTop,
            drawers: blockDrawers,
            layer: "front",
          });
        }
        if (frame?.clip) writer.restoreGraphicsState(pageIndex);
        break;
      }
      case "table":
        if (block.sourceBlock.style?.floating && pageSettings) {
          const width = resolveCanvasTableWidth(
            block.sourceBlock,
            contentWidth,
          );
          const rect = resolveFloatingTableRect({
            floating: block.sourceBlock.style.floating,
            pageSettings,
            contentLeft: originX,
            contentTop,
            contentWidth,
            anchorTop: cursorY,
            width,
            height: block.floatingTableHeight ?? 1,
            pageIndex,
          });
          rect.y += block.floatingTableOffsetY ?? 0;
          await drawTableBlock(
            writer,
            pageIndex,
            { ...block, estimatedHeight: rect.height },
            document,
            rect.x,
            rect.y,
            contentWidth,
            fontRegistry,
            listOrdinals,
            blockDrawers,
            pageSettings,
          );
          break;
        }
        await drawTableBlock(
          writer,
          pageIndex,
          block,
          document,
          originX,
          cursorY,
          contentWidth,
          fontRegistry,
          listOrdinals,
          blockDrawers,
          pageSettings,
        );
        break;
      default:
        assertNever(block.sourceBlock, "block");
    }

    // `w:between`: a horizontal border at the bottom of this paragraph when the
    // next sibling paragraph (same page, different id) also defines a matching
    // `between` edge. Mirrors the canvas renderer; cross-page is naturally
    // suppressed because the block list is per-page.
    if (block.sourceBlock.type === "paragraph" && block.layout) {
      const nextBlock = blocks[blockIndex + 1];
      if (
        !block.paragraphFrame &&
        !nextBlock?.paragraphFrame &&
        nextBlock?.sourceBlock.type === "paragraph" &&
        nextBlock.layout &&
        nextBlock.sourceBlock.id !== block.sourceBlock.id
      ) {
        const curStyle = resolveParagraphStyleForPage(
          block.sourceBlock,
          document.styles,
          pageIndex,
        );
        const nextStyle = resolveParagraphStyleForPage(
          nextBlock.sourceBlock,
          document.styles,
          pageIndex,
        );
        if (paragraphBetweenBorderMatches(curStyle, nextStyle)) {
          const spacingBefore =
            block.appliedSpacingBefore ??
            (block.layout.startOffset === 0 && cursorY > originY
              ? (curStyle.spacingBefore ?? 0)
              : 0);
          const textTop =
            cursorY + spacingBefore + getParagraphBorderInsets(curStyle).top;
          let linesHeight = 0;
          for (const line of block.layout.lines) {
            linesHeight = Math.max(linesHeight, line.top + line.height);
          }
          const betweenY = textTop + linesHeight;
          const barLeft = originX + (curStyle.indentLeft ?? 0);
          const barRight = originX + contentWidth - (curStyle.indentRight ?? 0);
          const between = curStyle.borderBetween!;
          writer.drawLine(pageIndex, {
            x1: pxToPt(barLeft),
            y1: pxToPt(betweenY),
            x2: pxToPt(barRight),
            y2: pxToPt(betweenY),
            stroke: between.color,
            lineWidth: between.width,
            dashArray: borderDashArray(between.type),
          });
        }
      }
    }

    cursorY += Math.max(0, block.estimatedHeight);
  }
  for (const { entry, scene } of chartLayers?.front ?? []) {
    drawNativeChartSceneToPdf(
      writer,
      fontRegistry,
      pageIndex,
      scene,
      entry.object.bounds.left,
      entry.object.bounds.top,
    );
  }
}
