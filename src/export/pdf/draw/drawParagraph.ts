import type {
  EditorBorderStyle,
  EditorDocument,
  EditorLayoutLine,
  EditorParagraphNode,
  EditorParagraphStyle,
} from "@/core/model.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { getParagraphBorderInsets } from "@/layoutProjection/index.js";
import { pxToPt } from "@/export/pdf/units.js";
import { TEXT_BASELINE_RATIO } from "@/core/layoutConstants.js";
import { borderDashArray } from "./borderDash.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import { drawFragmentText } from "./drawFragment.js";
import { drawListPrefix } from "./lists.js";
import type { BlockDrawers } from "./blockDrawers.js";

/**
 * Paints paragraph shading (`w:shd`) and borders (`w:pBdr`) for PDF export,
 * mirroring the canvas renderer. Coordinates arrive in pixels and are converted
 * to points; border widths are stored in points and used directly. Dashed and
 * dotted edges use {@link borderDashArray} to match the canvas renderer.
 */
export function drawParagraphDecorations(
  writer: OasisPdfWriter,
  pageIndex: number,
  paragraphStyle: EditorParagraphStyle,
  lines: EditorLayoutLine[],
  originX: number,
  contentTop: number,
  contentWidth: number,
): void {
  const edges: Array<
    [EditorBorderStyle | null | undefined, "top" | "right" | "bottom" | "left"]
  > = [
    [paragraphStyle.borderTop, "top"],
    [paragraphStyle.borderRight, "right"],
    [paragraphStyle.borderBottom, "bottom"],
    [paragraphStyle.borderLeft, "left"],
  ];
  const hasBorder =
    edges.some(
      ([border]): boolean | null | undefined =>
        border && border.type !== "none" && border.width > 0,
    ) ||
    (paragraphStyle.borderBar != null &&
      paragraphStyle.borderBar.type !== "none" &&
      paragraphStyle.borderBar.width > 0);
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
  const bottom = contentTop + boxHeight;

  const boxWidth = Math.max(0, right - left);
  if (paragraphStyle.shading) {
    writer.drawRect(pageIndex, {
      x: pxToPt(left),
      y: pxToPt(contentTop),
      width: pxToPt(boxWidth),
      height: pxToPt(boxHeight),
      fill: paragraphStyle.shading,
    });
  }
  if (paragraphStyle.shadingPattern) {
    const primitives = buildShadingPatternPrimitives(
      paragraphStyle.shadingPattern,
      boxWidth,
      boxHeight,
    );
    if (primitives) {
      const x = pxToPt(left);
      const y = pxToPt(contentTop);
      if (primitives.solidFill) {
        writer.drawRect(pageIndex, {
          x,
          y,
          width: pxToPt(boxWidth),
          height: pxToPt(boxHeight),
          fill: primitives.solidFill,
        });
      }
      const foreground = paragraphStyle.shadingPattern.foreground ?? "#000000";
      for (const dot of primitives.dots) {
        writer.drawRect(pageIndex, {
          x: x + pxToPt(dot.x),
          y: y + pxToPt(dot.y),
          width: pxToPt(dot.r * 2),
          height: pxToPt(dot.r * 2),
          fill: foreground,
        });
      }
      for (const segment of primitives.lines) {
        writer.drawLine(pageIndex, {
          x1: x + pxToPt(segment.x1),
          y1: y + pxToPt(segment.y1),
          x2: x + pxToPt(segment.x2),
          y2: y + pxToPt(segment.y2),
          stroke: foreground,
          lineWidth: primitives.lineWidth,
        });
      }
    }
  }

  for (const [border, side] of edges) {
    if (!border || border.type === "none" || border.width <= 0) {
      continue;
    }
    const [x1, y1, x2, y2] =
      side === "top"
        ? [left, contentTop, right, contentTop]
        : side === "bottom"
          ? [left, bottom, right, bottom]
          : side === "left"
            ? [left, contentTop, left, bottom]
            : [right, contentTop, right, bottom];
    writer.drawLine(pageIndex, {
      x1: pxToPt(x1),
      y1: pxToPt(y1),
      x2: pxToPt(x2),
      y2: pxToPt(y2),
      stroke: border.color,
      lineWidth: border.width,
      dashArray: borderDashArray(border.type),
    });
  }

  // `w:bar`: a vertical stroke at the paragraph's leading edge, drawn at the
  // box's left boundary (mirrors the canvas renderer).
  const bar = paragraphStyle.borderBar;
  if (bar && bar.type !== "none" && bar.width > 0) {
    writer.drawLine(pageIndex, {
      x1: pxToPt(left),
      y1: pxToPt(contentTop),
      x2: pxToPt(left),
      y2: pxToPt(bottom),
      stroke: bar.color,
      lineWidth: bar.width,
      dashArray: borderDashArray(bar.type),
    });
  }
}

const LINE_NUMBER_FONT_SIZE_PX = 12;
/** Approximate digit advance of the label font, used to right-align labels. */
const LINE_NUMBER_DIGIT_WIDTH_EM = 0.507;

export async function drawParagraph(
  writer: OasisPdfWriter,
  pageIndex: number,
  paragraph: EditorParagraphNode,
  lines: EditorLayoutLine[],
  document: EditorDocument,
  originX: number,
  originY: number,
  fontRegistry: PdfFontRegistry,
  listOrdinals: Map<string, string>,
  drawers: BlockDrawers,
): Promise<void> {
  for (const line of lines) {
    if (line.lineNumber) {
      // Section line number (w:lnNumType): right-aligned in the left margin.
      const label = String(line.lineNumber.value);
      const fontSizePx = LINE_NUMBER_FONT_SIZE_PX;
      const face = fontRegistry.resolveFontFace({
        fontFamily: "Calibri",
        bold: false,
        italic: false,
      });
      writer.drawText(pageIndex, {
        x: pxToPt(
          originX -
            line.lineNumber.distance -
            label.length * fontSizePx * LINE_NUMBER_DIGIT_WIDTH_EM,
        ),
        y: pxToPt(originY + line.top + line.height * TEXT_BASELINE_RATIO),
        text: label,
        fontSize: pxToPt(fontSizePx),
        color: "#000000",
        bold: false,
        italic: false,
        fontResourceName: face.writerResourceName,
      });
    }
    for (const x of line.barTabPositionsPx ?? []) {
      writer.drawLine(pageIndex, {
        x1: pxToPt(originX + x),
        y1: pxToPt(originY + line.top),
        x2: pxToPt(originX + x),
        y2: pxToPt(originY + line.top + line.height),
        stroke: "#000000",
        lineWidth: pxToPt(1),
      });
    }
    await drawListPrefix(
      writer,
      pageIndex,
      paragraph,
      line,
      document,
      originX,
      originY,
      fontRegistry,
      listOrdinals,
    );
    for (const fragment of line.fragments) {
      await drawFragmentText(
        writer,
        pageIndex,
        paragraph,
        line,
        fragment,
        document,
        originX,
        originY,
        fontRegistry,
        drawers,
      );
    }
  }
}
