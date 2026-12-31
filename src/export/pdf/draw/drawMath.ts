import type { EditorMathExpression } from "@/core/model.js";
import { layoutMathExpression } from "@/core/math/mathLayout.js";
import type { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { mathFontLayoutDefaults } from "@/export/pdf/fonts/mathFont.js";
import { pxToPt } from "../units.js";

export interface DrawMathOptions {
  writer: OasisPdfWriter;
  fonts: PdfFontRegistry;
  pageIndex: number;
  expression: EditorMathExpression;
  /** Left edge and text baseline, in layout pixels. */
  x: number;
  baselineY: number;
  fontSizePx: number;
  color: string;
}

/** PDF backend for the same MathLayout ops the Canvas painter consumes. */
export function drawMathExpressionToPdf(options: DrawMathOptions): void {
  const {
    writer,
    fonts,
    pageIndex,
    expression,
    x,
    baselineY,
    fontSizePx,
    color,
  } = options;
  const layout = layoutMathExpression(expression, {
    fontSize: fontSizePx,
    ...mathFontLayoutDefaults(),
  });
  const face = fonts.resolveFontFace({
    fontFamily: "Cambria Math",
    bold: false,
    italic: false,
  });
  for (const op of layout.ops) {
    if (op.kind === "glyph") {
      writer.drawText(pageIndex, {
        x: pxToPt(x + op.x),
        // Layout offsets grow downward; PDF baseline coordinates grow upward.
        y: pxToPt(baselineY - op.baseline),
        text: op.text,
        fontSize: pxToPt(op.fontSize),
        color: op.style?.color ?? color,
        bold: op.style?.bold,
        italic: op.style?.italic,
        fontResourceName: face.writerResourceName,
      });
      continue;
    }
    if (op.kind === "line") {
      writer.drawLine(pageIndex, {
        x1: pxToPt(x + op.x1),
        y1: pxToPt(baselineY - op.y1),
        x2: pxToPt(x + op.x2),
        y2: pxToPt(baselineY - op.y2),
        stroke: color,
        lineWidth: pxToPt(op.thickness),
      });
      continue;
    }
    writer.drawLine(pageIndex, {
      x1: pxToPt(x + op.x1),
      y1: pxToPt(baselineY - op.y),
      x2: pxToPt(x + op.x2),
      y2: pxToPt(baselineY - op.y),
      stroke: color,
      lineWidth: pxToPt(op.thickness),
    });
  }
}
