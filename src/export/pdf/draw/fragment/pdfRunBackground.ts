import type {
  EditorLayoutFragment,
  EditorLayoutLine,
  EditorTextStyle,
} from "@/core/model.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { DEFAULT_FONT_SIZE_PX, pxToPt } from "@/export/pdf/units.js";
import { PX_PER_POINT } from "@/layoutProjection/constants.js";
import { resolveFragmentBounds } from "../fragmentGeometry.js";

export function fragmentRectPt(
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  styles: Required<EditorTextStyle>,
  originX: number,
  originY: number,
  yOffset: number,
  heightShrink: number,
): { x: number; y: number; width: number; height: number } | null {
  const bounds = resolveFragmentBounds(
    line,
    fragment,
    styles.fontSize ?? DEFAULT_FONT_SIZE_PX,
  );
  if (!bounds) return null;
  return {
    x: pxToPt(originX + bounds.left),
    y: pxToPt(originY + line.top + yOffset),
    width: pxToPt(Math.max(0, bounds.right - bounds.left)),
    height: pxToPt(Math.max(2, line.height - heightShrink)),
  };
}

export function drawFragmentHighlight(
  writer: OasisPdfWriter,
  pageIndex: number,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  originX: number,
  originY: number,
  styles: Required<EditorTextStyle>,
): void {
  if (!styles.highlight) return;
  const rect = fragmentRectPt(line, fragment, styles, originX, originY, 2, 4);
  if (!rect) return;
  writer.drawRect(pageIndex, { ...rect, fill: styles.highlight });
}

export function drawFragmentShading(
  writer: OasisPdfWriter,
  pageIndex: number,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  originX: number,
  originY: number,
  styles: Required<EditorTextStyle>,
): void {
  if (!styles.shading && !styles.shadingPattern) return;
  const rect = fragmentRectPt(line, fragment, styles, originX, originY, 2, 4);
  if (!rect) return;
  if (styles.shading)
    writer.drawRect(pageIndex, { ...rect, fill: styles.shading });
  if (!styles.shadingPattern) return;
  const width = rect.width;
  const height = rect.height;
  const primitives = buildShadingPatternPrimitives(
    styles.shadingPattern,
    width,
    height,
  );
  if (!primitives) return;
  if (primitives.solidFill) {
    writer.drawRect(pageIndex, { ...rect, fill: primitives.solidFill });
  }
  const foreground = styles.shadingPattern.foreground ?? "#000000";
  for (const dot of primitives.dots) {
    writer.drawRect(pageIndex, {
      x: rect.x + dot.x,
      y: rect.y + dot.y,
      width: dot.r * 2,
      height: dot.r * 2,
      fill: foreground,
    });
  }
  for (const segment of primitives.lines) {
    writer.drawLine(pageIndex, {
      x1: rect.x + segment.x1,
      y1: rect.y + segment.y1,
      x2: rect.x + segment.x2,
      y2: rect.y + segment.y2,
      stroke: foreground,
      lineWidth: primitives.lineWidth,
    });
  }
}

export function drawFragmentBorder(
  writer: OasisPdfWriter,
  pageIndex: number,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  originX: number,
  originY: number,
  styles: Required<EditorTextStyle>,
): void {
  const border = styles.textBorder;
  if (!border || border.type === "none" || border.width <= 0) return;
  const rect = fragmentRectPt(line, fragment, styles, originX, originY, 1, 2);
  if (!rect) return;
  writer.drawRect(pageIndex, {
    ...rect,
    stroke: border.color,
    lineWidth: pxToPt(Math.max(0.5, border.width * PX_PER_POINT)),
  });
}
