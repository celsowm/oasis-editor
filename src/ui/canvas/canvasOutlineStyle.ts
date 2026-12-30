import type { EditorOutlineLineStyle } from "@/core/model.js";
import { resolveOutlineDashPatternPt } from "@/core/lineDash.js";
import { PX_PER_POINT } from "@/core/units.js";

/**
 * Applies shared DrawingML outline styling to a canvas context. Dash lengths
 * are derived from the line width for custom patterns, then converted from
 * typographic points to canvas pixels.
 */
export function applyCanvasOutlineStyle(
  ctx: CanvasRenderingContext2D,
  style: EditorOutlineLineStyle,
  lineWidthPt: number,
): void {
  if (style.cap) {
    ctx.lineCap = style.cap === "flat" ? "butt" : style.cap;
  }
  if (style.join) {
    ctx.lineJoin = style.join;
    if (style.join === "miter") {
      ctx.miterLimit = style.miterLimit ?? 8;
    }
  } else if (style.miterLimit !== undefined) {
    ctx.miterLimit = style.miterLimit;
  }
  const dashPattern = resolveOutlineDashPatternPt({
    dash: style.dash,
    customDash: style.customDash,
    lineWidthPt,
  });
  ctx.setLineDash(dashPattern.map((value): number => value * PX_PER_POINT));
}
