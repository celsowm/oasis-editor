import type { CachedSmartArtScene } from "@/ooxml/word/smartArtCachedScene.js";
import { layoutSmartArtCachedText } from "@/ooxml/word/smartArtCachedTextLayout.js";
import type { EditorNativeSmartArtData } from "@/core/model.js";
import type {
  OasisPdfWriter,
  OasisPdfPathSegment,
} from "@/export/pdf/OasisPdfWriter.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { pxToPt } from "@/export/pdf/units.js";
import { layoutNativeSmartArt } from "@/ooxml/word/nativeSmartArtLayout.js";

import { smartArtPaint } from "@/ooxml/word/smartArtPalette.js";

export function drawNativeSmartArtToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  diagram: EditorNativeSmartArtData,
  x: number,
  y: number,
): void {
  const paint = smartArtPaint(diagram.model.palette);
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
          stroke: paint.stroke,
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
        fill: paint.fill,
        stroke: paint.stroke,
        lineWidth: pxToPt(1.5),
      });
      for (const label of node.label) {
        writer.drawText(pageIndex, {
          x: xx(label.x),
          y: yy(label.baseline),
          text: label.text,
          fontSize: pxToPt(label.size),
          fontResourceName: face.writerResourceName,
          color: paint.text,
          bold: false,
        });
      }
    }
  } finally {
    writer.restoreGraphicsState(pageIndex);
  }
}

/** The drawing cache is the visual authority of this supported imported
 * subset. Its native decorative geometry and text retain source z-order. */
export function drawCachedSmartArtToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  scene: CachedSmartArtScene,
  x: number,
  y: number,
): void {
  const xx = (v: number): number => pxToPt(x + v);
  const yy = (v: number): number => pxToPt(y + v);
  writer.saveGraphicsState(pageIndex);
  try {
    writer.clipRect(
      pageIndex,
      xx(0),
      yy(0),
      pxToPt(scene.width),
      pxToPt(scene.height),
    );
    for (const shape of scene.shapes) {
      const segments: OasisPdfPathSegment[] = shape.path.map((seg) => {
        switch (seg.type) {
          case "close":
            return seg;
          case "move":
          case "line":
            return { type: seg.type, x: xx(seg.x), y: yy(seg.y) };
          case "cubic":
            return {
              type: "cubic",
              x1: xx(seg.x1),
              y1: yy(seg.y1),
              x2: xx(seg.x2),
              y2: yy(seg.y2),
              x: xx(seg.x),
              y: yy(seg.y),
            };
        }
      });
      writer.drawPath(pageIndex, {
        segments,
        fill: shape.fill,
        stroke: shape.lineWidth > 0 ? shape.stroke : undefined,
        lineWidth: pxToPt(shape.lineWidth),
      });
      if (shape.text && shape.text.box.width > 0 && shape.text.box.height > 0) {
        const b = shape.text.box;
        writer.saveGraphicsState(pageIndex);
        try {
          if (shape.text.rotation) {
            writer.rotateAbout(
              pageIndex,
              xx(b.x + b.width / 2),
              yy(b.y + b.height / 2),
              shape.text.rotation,
            );
          }
          writer.clipRect(
            pageIndex,
            xx(b.x),
            yy(b.y),
            pxToPt(b.width),
            pxToPt(b.height),
          );
          for (const label of layoutSmartArtCachedText(shape.text)) {
            const face = fonts.resolveFontFace({
              fontFamily: label.family,
              bold: label.bold,
              italic: label.italic,
            });
            writer.drawText(pageIndex, {
              x: xx(label.x),
              y: yy(label.baseline),
              text: label.text,
              fontSize: pxToPt(label.size),
              color: label.color,
              bold: label.bold,
              italic: label.italic,
              fontResourceName: face.writerResourceName,
            });
          }
        } finally {
          writer.restoreGraphicsState(pageIndex);
        }
      }
    }
  } finally {
    writer.restoreGraphicsState(pageIndex);
  }
}
