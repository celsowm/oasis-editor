import type { EditorMathExpression, EditorMathSettings } from "@/core/model.js";
import { mathBaselineOffset } from "@/core/math/mathLayoutBox.js";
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
  mathSettings?: EditorMathSettings;
  maxWidth?: number;
  lineHeight?: number;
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
    mathSettings,
    maxWidth,
  } = options;
  const layout = layoutMathExpression(expression, {
    fontSize: fontSizePx,
    mathSettings,
    maxWidth,
    ...mathFontLayoutDefaults(),
  });
  const faces = new Map<
    string,
    ReturnType<PdfFontRegistry["resolveFontFace"]>
  >();
  const faceFor = (
    family: string | undefined,
  ): ReturnType<PdfFontRegistry["resolveFontFace"]> => {
    const key = family ?? "Cambria Math";
    let face = faces.get(key);
    if (!face) {
      face = fonts.resolveFontFace({
        fontFamily: key,
        bold: false,
        italic: false,
      });
      faces.set(key, face);
    }
    return face;
  };
  const firstBaseline =
    baselineY + mathBaselineOffset(layout, options.lineHeight);
  for (const op of layout.ops) {
    if (op.kind === "glyph") {
      const face = faceFor(op.style?.fontFamily);
      writer.drawText(pageIndex, {
        x: pxToPt(x + op.x),
        // The writer converts top-down page coordinates to PDF coordinates.
        y: pxToPt(firstBaseline + op.baseline),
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
        y1: pxToPt(firstBaseline + op.y1),
        x2: pxToPt(x + op.x2),
        y2: pxToPt(firstBaseline + op.y2),
        stroke: color,
        lineWidth: pxToPt(op.thickness),
      });
      continue;
    }
    writer.drawLine(pageIndex, {
      x1: pxToPt(x + op.x1),
      y1: pxToPt(firstBaseline + op.y),
      x2: pxToPt(x + op.x2),
      y2: pxToPt(firstBaseline + op.y),
      stroke: color,
      lineWidth: pxToPt(op.thickness),
    });
  }
}
