import { resolveParagraphSpacingBefore } from "@/core/model.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import type {
  EditorLayoutLine,
  EditorLayoutBlock,
  EditorPageSettings,
  EditorParagraphStyle,
  EditorState,
} from "@/core/model.js";
import { findFootnoteReference } from "@/core/footnotes.js";
import {
  FOOTNOTE_MARKER_GUTTER_PX,
  PX_PER_POINT,
  getParagraphBorderInsets,
  paragraphBetweenBorderMatches,
} from "@/layoutProjection/index.js";
import {
  drawFloatingImagesForParagraph,
  drawParagraph,
  resolveCanvasTextRenderMetrics,
} from "./canvasParagraphPainter.js";
import { drawBorderBox, type CanvasBorderEdge } from "./canvasBorders.js";
import { drawTable } from "./canvasTablePainter.js";
import { resolveCanvasTableWidth } from "./CanvasTableLayout.js";
import {
  collectBlockListChartPaint,
  applyChartPaintPreview,
  hasFloatingNativeCharts,
} from "@/layoutProjection/floatingNativeCharts.js";
import { paintNativeChartScene } from "./canvasNativeChartPainter.js";
import { resolveFloatingTableRect } from "@/layoutProjection/floatingObjects.js";
import { drawFloatingTextBoxesForParagraph } from "./canvasTextBoxPainter.js";
import { drawDropCapForParagraph } from "./canvasDropCapPainter.js";
import { resolveParagraphStyleForPage } from "@/core/geometry/indentation.js";
import type { CanvasBlockPainters } from "./canvasBlockPainters.js";
import type { DragPreviewStore } from "./dragPreview.js";
import { defaultDragPreviewStore } from "./dragPreview.js";

/**
 * The concrete block painters threaded through the canvas paint pipeline so
 * text-box content can recurse into paragraphs/tables without those modules
 * importing each other. `canvasBlockPainter` is the orchestrator that owns this
 * wiring.
 */
const canvasBlockPainters: CanvasBlockPainters = { drawParagraph, drawTable };

function toCanvasEdge(
  border: EditorParagraphStyle["borderTop"],
): CanvasBorderEdge | undefined {
  if (!border) {
    return undefined;
  }
  return {
    width: border.width * PX_PER_POINT,
    color: border.color,
    type: border.type,
  };
}

/**
 * Paints paragraph shading (`w:shd`) and borders (`w:pBdr`) behind/around the
 * paragraph content. The box spans the indent-aware text width and the height
 * of the laid-out lines. Border widths are stored in points and converted to
 * pixels here.
 */
function drawParagraphDecorations(
  ctx: CanvasRenderingContext2D,
  paragraphStyle: EditorParagraphStyle,
  lines: EditorLayoutLine[],
  originX: number,
  contentTop: number,
  contentWidth: number,
): void {
  const hasBorder =
    !!paragraphStyle.borderTop ||
    !!paragraphStyle.borderRight ||
    !!paragraphStyle.borderBottom ||
    !!paragraphStyle.borderLeft ||
    !!paragraphStyle.borderBar;
  if (!paragraphStyle.shading && !paragraphStyle.shadingPattern && !hasBorder) {
    return;
  }

  let linesHeight = 0;
  for (const line of lines) {
    linesHeight = Math.max(linesHeight, line.top + line.height);
  }
  if (linesHeight <= 0) {
    return;
  }

  const insets = getParagraphBorderInsets(paragraphStyle);
  const boxHeight = insets.top + linesHeight + insets.bottom;
  const left = originX + (paragraphStyle.indentLeft ?? 0);
  const right = originX + contentWidth - (paragraphStyle.indentRight ?? 0);
  const width = Math.max(0, right - left);

  if (paragraphStyle.shading) {
    ctx.save();
    ctx.fillStyle = paragraphStyle.shading;
    ctx.fillRect(left, contentTop, width, boxHeight);
    ctx.restore();
  }
  if (paragraphStyle.shadingPattern) {
    const primitives = buildShadingPatternPrimitives(
      paragraphStyle.shadingPattern,
      width,
      boxHeight,
    );
    if (primitives) {
      ctx.save();
      if (primitives.solidFill) {
        ctx.fillStyle = primitives.solidFill;
        ctx.fillRect(left, contentTop, width, boxHeight);
      }
      ctx.fillStyle = paragraphStyle.shadingPattern.foreground ?? "#000000";
      ctx.strokeStyle = paragraphStyle.shadingPattern.foreground ?? "#000000";
      ctx.lineWidth = primitives.lineWidth;
      for (const dot of primitives.dots) {
        ctx.beginPath();
        ctx.arc(left + dot.x, contentTop + dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (primitives.lines.length > 0) {
        ctx.beginPath();
        for (const segment of primitives.lines) {
          ctx.moveTo(left + segment.x1, contentTop + segment.y1);
          ctx.lineTo(left + segment.x2, contentTop + segment.y2);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (hasBorder) {
    drawBorderBox(ctx, left, contentTop, width, boxHeight, {
      top: toCanvasEdge(paragraphStyle.borderTop),
      right: toCanvasEdge(paragraphStyle.borderRight),
      bottom: toCanvasEdge(paragraphStyle.borderBottom),
      left: toCanvasEdge(paragraphStyle.borderLeft),
    });
  }

  // `w:bar`: a vertical stroke at the paragraph's leading edge, drawn at the
  // box's left boundary. Drawn as a zero-width box with only a "left" edge so
  // the dash/solid/dotted logic is reused.
  if (paragraphStyle.borderBar) {
    drawBorderBox(ctx, left, contentTop, 0, boxHeight, {
      left: toCanvasEdge(paragraphStyle.borderBar),
    });
  }
}

export function renderBlockList(
  ctx: CanvasRenderingContext2D,
  state: EditorState,
  blocks: EditorLayoutBlock[],
  originX: number,
  originY: number,
  contentWidth: number,
  pageIndex: number,
  onUpdate: () => void,
  pageSettings?: EditorPageSettings,
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore,
  paintCharts = true,
): void {
  const collectedChartLayers =
    pageSettings && paintCharts && hasFloatingNativeCharts(state.document)
      ? collectBlockListChartPaint(
          blocks,
          state.document,
          originX,
          originY,
          pageIndex,
        )
      : undefined;
  let chartLayers: ReturnType<typeof collectBlockListChartPaint> | undefined;
  if (
    collectedChartLayers &&
    (collectedChartLayers.behind.length > 0 ||
      collectedChartLayers.front.length > 0)
  ) {
    const chartPreview = (dragPreviewStore ?? defaultDragPreviewStore()).get();
    chartLayers = {
      behind: applyChartPaintPreview(collectedChartLayers.behind, chartPreview),
      front: applyChartPaintPreview(collectedChartLayers.front, chartPreview),
    };
  }
  for (const { entry, scene } of chartLayers?.behind ?? []) {
    paintNativeChartScene(
      ctx,
      scene,
      entry.object.bounds.left,
      entry.object.bounds.top,
    );
  }
  let cursorY = originY;
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex]!;
    if (block.sourceBlock.type === "paragraph" && block.layout) {
      const paragraphStyle = resolveParagraphStyleForPage(
        block.sourceBlock,
        state.document.styles,
        pageIndex,
      );
      const spacingBefore =
        block.appliedSpacingBefore ??
        (block.layout.startOffset === 0
          ? resolveParagraphSpacingBefore(paragraphStyle)
          : 0);
      const boxTop = cursorY + spacingBefore;
      const textTop = boxTop + getParagraphBorderInsets(paragraphStyle).top;
      drawParagraphDecorations(
        ctx,
        paragraphStyle,
        block.layout.lines,
        originX,
        boxTop,
        contentWidth,
      );

      if (pageSettings) {
        drawFloatingTextBoxesForParagraph({
          ctx,
          paragraphLines: block.layout.lines,
          state,
          pageSettings,
          contentLeft: originX,
          contentTop: originY,
          contentWidth,
          paragraphTop: textTop,
          pageIndex,
          onUpdate,
          layer: "behind",
          painters: canvasBlockPainters,
          dragPreviewStore,
        });
        drawFloatingImagesForParagraph({
          ctx,
          paragraphLines: block.layout.lines,
          state,
          pageSettings,
          contentLeft: originX,
          contentTop: originY,
          contentWidth,
          paragraphTop: textTop,
          pageIndex,
          mirrorMargins: state.document.settings?.mirrorMargins,
          onUpdate,
          layer: "behind",
          dragPreviewStore,
        });
      }

      drawParagraph(
        ctx,
        block.sourceBlock,
        block.layout.lines,
        state,
        originX,
        textTop,
        onUpdate,
        canvasBlockPainters,
        pageIndex,
        dragPreviewStore,
      );

      if (block.sourceBlock.dropCap) {
        drawDropCapForParagraph({
          ctx,
          paragraph: block.sourceBlock,
          lines: block.layout.lines,
          originX,
          paragraphTop: textTop,
        });
      }

      if (pageSettings) {
        drawFloatingTextBoxesForParagraph({
          ctx,
          paragraphLines: block.layout.lines,
          state,
          pageSettings,
          contentLeft: originX,
          contentTop: originY,
          contentWidth,
          paragraphTop: textTop,
          pageIndex,
          onUpdate,
          layer: "front",
          painters: canvasBlockPainters,
          dragPreviewStore,
        });
        drawFloatingImagesForParagraph({
          ctx,
          paragraphLines: block.layout.lines,
          state,
          pageSettings,
          contentLeft: originX,
          contentTop: originY,
          contentWidth,
          paragraphTop: textTop,
          pageIndex,
          mirrorMargins: state.document.settings?.mirrorMargins,
          onUpdate,
          layer: "front",
          dragPreviewStore,
        });
      }

      // `w:between`: a horizontal border drawn at the bottom of this paragraph
      // when the next sibling paragraph (same page, different id) also defines a
      // matching `between` edge. Word suppresses it across page breaks; since
      // the block list is per-page, a next-block on the next page is simply not
      // in this array.
      const nextBlock = blocks[blockIndex + 1];
      if (
        nextBlock?.sourceBlock.type === "paragraph" &&
        nextBlock.layout &&
        nextBlock.sourceBlock.id !== block.sourceBlock.id
      ) {
        const nextStyle = resolveParagraphStyleForPage(
          nextBlock.sourceBlock,
          state.document.styles,
          pageIndex,
        );
        if (paragraphBetweenBorderMatches(paragraphStyle, nextStyle)) {
          let linesHeight = 0;
          for (const line of block.layout.lines) {
            linesHeight = Math.max(linesHeight, line.top + line.height);
          }
          const betweenY = textTop + linesHeight;
          const barLeft = originX + (paragraphStyle.indentLeft ?? 0);
          const barRight =
            originX + contentWidth - (paragraphStyle.indentRight ?? 0);
          drawBorderBox(
            ctx,
            barLeft,
            betweenY,
            Math.max(0, barRight - barLeft),
            0,
            { top: toCanvasEdge(paragraphStyle.borderBetween) },
          );
        }
      }
    } else if (block.sourceBlock.type === "table") {
      const floating = block.sourceBlock.style?.floating;
      if (floating && pageSettings) {
        const width = resolveCanvasTableWidth(block.sourceBlock, contentWidth);
        const rect = resolveFloatingTableRect({
          floating,
          pageSettings,
          contentLeft: originX,
          contentTop: originY,
          contentWidth,
          anchorTop: cursorY,
          width,
          height: block.floatingTableHeight ?? 1,
          pageIndex,
        });
        rect.y += block.floatingTableOffsetY ?? 0;
        drawTable(
          ctx,
          block.sourceBlock,
          undefined,
          state,
          rect.x,
          rect.y,
          contentWidth,
          rect.height,
          pageIndex,
          onUpdate,
          canvasBlockPainters,
        );
        cursorY += Math.max(0, block.estimatedHeight);
        continue;
      }
      drawTable(
        ctx,
        block.sourceBlock,
        block.tableSegment,
        state,
        originX,
        cursorY,
        contentWidth,
        block.estimatedHeight,
        pageIndex,
        onUpdate,
        canvasBlockPainters,
      );
    }
    cursorY += Math.max(0, block.estimatedHeight);
  }
  for (const { entry, scene } of chartLayers?.front ?? []) {
    paintNativeChartScene(
      ctx,
      scene,
      entry.object.bounds.left,
      entry.object.bounds.top,
    );
  }
}

export function renderFootnoteBlockList(
  ctx: CanvasRenderingContext2D,
  state: EditorState,
  blocks: EditorLayoutBlock[],
  footnoteReferenceIds: string[],
  originX: number,
  originY: number,
  contentWidth: number,
  pageIndex: number,
  onUpdate: () => void,
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore,
  columnCount = 1,
): void {
  const columnCursor = new Map<number, number>();
  const columns = Math.max(1, Math.floor(columnCount));
  const columnGap = 18;
  const columnWidth =
    columns > 1
      ? Math.max(24, (contentWidth - columnGap * (columns - 1)) / columns)
      : contentWidth;
  const markerDrawn = new Set<string>();
  const markerByFootnoteId = new Map(
    footnoteReferenceIds.map((footnoteId): [string, string] => [
      footnoteId,
      findFootnoteReference(state.document, footnoteId)?.run.text ?? "",
    ]),
  );
  for (const block of blocks) {
    const column = Math.max(0, Math.min(columns - 1, block.columnIndex ?? 0));
    const cursorY = columnCursor.get(column) ?? originY;
    const blockOriginX = originX + column * (columnWidth + columnGap);
    const owningFootnoteId = footnoteReferenceIds.find((footnoteId): boolean =>
      block.blockId.startsWith(`${footnoteId}:`),
    );
    if (owningFootnoteId && !markerDrawn.has(owningFootnoteId)) {
      // A continued paragraph (laid out from a later line) carries no marker.
      const marker =
        (block.layout?.startOffset ?? 0) > 0
          ? undefined
          : markerByFootnoteId.get(owningFootnoteId);
      if (marker) {
        const markerMetrics = resolveCanvasTextRenderMetrics(
          { superscript: true },
          11,
        );
        ctx.save();
        ctx.font = `400 ${markerMetrics.fontSize}px Calibri, sans-serif`;
        ctx.fillStyle = "#000000";
        ctx.fillText(
          marker,
          blockOriginX,
          cursorY + 12 + markerMetrics.baselineOffset,
        );
        ctx.restore();
      }
      markerDrawn.add(owningFootnoteId);
    }
    if (block.sourceBlock.type === "paragraph" && block.layout) {
      const paragraphStyle = resolveParagraphStyleForPage(
        block.sourceBlock,
        state.document.styles,
        pageIndex,
      );
      const spacingBefore =
        block.appliedSpacingBefore ??
        (block.layout.startOffset === 0
          ? resolveParagraphSpacingBefore(paragraphStyle)
          : 0);
      const boxTop = cursorY + spacingBefore;
      const textTop = boxTop + getParagraphBorderInsets(paragraphStyle).top;
      drawParagraphDecorations(
        ctx,
        paragraphStyle,
        block.layout.lines,
        blockOriginX + FOOTNOTE_MARKER_GUTTER_PX,
        boxTop,
        Math.max(24, columnWidth - FOOTNOTE_MARKER_GUTTER_PX),
      );
      drawParagraph(
        ctx,
        block.sourceBlock,
        block.layout.lines,
        state,
        blockOriginX + FOOTNOTE_MARKER_GUTTER_PX,
        textTop,
        onUpdate,
        canvasBlockPainters,
        pageIndex,
        dragPreviewStore,
      );
    } else if (block.sourceBlock.type === "table") {
      drawTable(
        ctx,
        block.sourceBlock,
        block.tableSegment,
        state,
        blockOriginX + FOOTNOTE_MARKER_GUTTER_PX,
        cursorY,
        Math.max(24, columnWidth - FOOTNOTE_MARKER_GUTTER_PX),
        block.estimatedHeight,
        pageIndex,
        onUpdate,
        canvasBlockPainters,
      );
    }
    columnCursor.set(column, cursorY + Math.max(0, block.estimatedHeight) + 2);
  }
}
