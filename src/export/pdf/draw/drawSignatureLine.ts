import type {
  EditorDocument,
  EditorImageRunData,
  EditorSignatureLineRunData,
} from "@/core/model.js";
import { registerPdfImageRun } from "@/export/pdf/images.js";
import type { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { pxToPt } from "@/export/pdf/units.js";
import {
  resolveSignatureLinePlaceholderGeometry,
  resolveSignatureLinePreviewSource,
  type SignatureLineRect,
} from "@/layoutProjection/signatureLine.js";

/** Draw a signature line preview image, or its deterministic placeholder. */
export async function drawSignatureLineObject(
  writer: OasisPdfWriter,
  pageIndex: number,
  document: EditorDocument,
  data: EditorSignatureLineRunData,
  rect: SignatureLineRect,
): Promise<void> {
  const src = resolveSignatureLinePreviewSource(document, data);
  if (src) {
    const resourceName = await registerPdfImageRun(writer, document, {
      src,
      width: data.width,
      height: data.height,
    } as EditorImageRunData);
    if (resourceName) {
      writer.drawImage(pageIndex, {
        resourceName,
        x: pxToPt(rect.left),
        y: pxToPt(rect.top),
        width: pxToPt(rect.width),
        height: pxToPt(rect.height),
        rotation: data.rotation,
      });
      return;
    }
  }
  const geometry = resolveSignatureLinePlaceholderGeometry(rect);
  const rotated = Boolean(data.rotation);
  if (rotated) {
    writer.saveGraphicsState(pageIndex);
    writer.rotateAbout(
      pageIndex,
      pxToPt(rect.left + rect.width / 2),
      pxToPt(rect.top + rect.height / 2),
      data.rotation!,
    );
  }
  writer.drawRect(pageIndex, {
    x: pxToPt(geometry.border.left),
    y: pxToPt(geometry.border.top),
    width: pxToPt(geometry.border.width),
    height: pxToPt(geometry.border.height),
    stroke: "#94a3b8",
    lineWidth: 0.75,
  });
  const drawSegment = (segment: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }): void => {
    writer.drawLine(pageIndex, {
      x1: pxToPt(segment.x1),
      y1: pxToPt(segment.y1),
      x2: pxToPt(segment.x2),
      y2: pxToPt(segment.y2),
      stroke: "#334155",
      lineWidth: 0.75,
    });
  };
  drawSegment(geometry.baseline);
  drawSegment(geometry.markA);
  drawSegment(geometry.markB);
  if (rotated) writer.restoreGraphicsState(pageIndex);
}
