import type { EditorNativeSmartArtData } from "@/core/model.js";
import type {
  OasisPdfWriter,
  OasisPdfPathSegment,
} from "@/export/pdf/OasisPdfWriter.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { pxToPt } from "@/export/pdf/units.js";
import {
  layoutNativeSmartArt,
  SMARTART_PAINT,
} from "@/ooxml/word/nativeSmartArtLayout.js";

export function drawNativeSmartArtToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  diagram: EditorNativeSmartArtData,
  x: number,
  y: number,
): void {
  const scene = layoutNativeSmartArt(
    diagram.model,
    diagram.width,
    diagram.height,
  );
  const xx = (v: number): number => pxToPt(x + v);
  const yy = (v: number): number => pxToPt(y + v);
  const face = fonts.resolveFontFace({
    fontFamily: "Arial",
    bold: false,
    italic: false,
  });
  writer.saveGraphicsState(pageIndex);
  try {
    writer.clipRect(
      pageIndex,
      xx(0),
      yy(0),
      pxToPt(scene.width),
      pxToPt(scene.height),
    );
    for (const { points } of scene.connectors) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!,
          b = points[i]!;
        writer.drawLine(pageIndex, {
          x1: xx(a.x),
          y1: yy(a.y),
          x2: xx(b.x),
          y2: yy(b.y),
          stroke: SMARTART_PAINT.stroke,
          lineWidth: pxToPt(1.5),
        });
      }
    }
    for (const node of scene.nodes) {
      const segments: OasisPdfPathSegment[] = node.polygon.map((p, i) => ({
        type: i === 0 ? "move" : "line",
        x: xx(p.x),
        y: yy(p.y),
      }));
      segments.push({ type: "close" });
      writer.drawPath(pageIndex, {
        segments,
        fill: SMARTART_PAINT.fill,
        stroke: SMARTART_PAINT.stroke,
        lineWidth: pxToPt(1.5),
      });
      for (const label of node.label) {
        writer.drawText(pageIndex, {
          x: xx(label.x),
          y: yy(label.baseline),
          text: label.text,
          fontSize: pxToPt(label.size),
          fontResourceName: face.writerResourceName,
          color: SMARTART_PAINT.text,
          bold: false,
        });
      }
    }
  } finally {
    writer.restoreGraphicsState(pageIndex);
  }
}
