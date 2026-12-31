import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type {
  EditorDocument,
  EditorDocumentDesign,
  EditorPageBorder,
  EditorPageSettings,
} from "@/core/model.js";
import { registerPdfImageRun } from "@/export/pdf/images.js";
import { pxToPt } from "../units.js";
import { resolvePageBorderLines } from "@/core/geometry/pageBorderGeometry.js";

export function drawPageBorder(
  writer: OasisPdfWriter,
  pageIndex: number,
  width: number,
  height: number,
  pageBorder?: EditorPageBorder | null,
  pageSettings?: EditorPageSettings,
): void {
  if (!pageBorder || !pageSettings) return;
  const margins = pageSettings.margins;
  const scaledSettings: EditorPageSettings = {
    ...pageSettings,
    width,
    height,
    margins: {
      top: pxToPt(margins.top),
      right: pxToPt(margins.right),
      bottom: pxToPt(margins.bottom),
      left: pxToPt(margins.left),
      header: pxToPt(margins.header),
      footer: pxToPt(margins.footer),
      gutter: pxToPt(margins.gutter),
    },
  };
  for (const line of resolvePageBorderLines(
    pageBorder,
    scaledSettings,
    pageIndex,
    width,
    height,
  )) {
    const dashArray =
      line.style === "dashed"
        ? [6, 4]
        : line.style === "dotted"
          ? [1, 3]
          : undefined;
    writer.drawLine(pageIndex, {
      x1: line.x1,
      y1: line.y1,
      x2: line.x2,
      y2: line.y2,
      stroke: line.color,
      lineWidth: line.width,
      ...(dashArray ? { dashArray } : {}),
    });
  }
}

export async function drawPageBackground(
  writer: OasisPdfWriter,
  pageIndex: number,
  width: number,
  height: number,
  design?: EditorDocumentDesign,
  pageBorder?: EditorPageBorder | null,
  document?: EditorDocument,
  pageSettings?: EditorPageSettings,
): Promise<void> {
  writer.drawRect(pageIndex, {
    x: 0,
    y: 0,
    width,
    height,
    fill: design?.pageColor || "#ffffff",
  });
  const pageBackgroundPicture = design?.pageBackgroundPicture;
  if (pageBackgroundPicture?.src && document) {
    const image = {
      src: pageBackgroundPicture.src,
      width: 128,
      height: 128,
    };
    const resourceName = await registerPdfImageRun(writer, document, image);
    if (resourceName) {
      if (pageBackgroundPicture.fillMode === "tile") {
        const tileWidth = image.width;
        const tileHeight = image.height;
        const maxTiles = 1024;
        let count = 0;
        for (let y = 0; y < height && count < maxTiles; y += tileHeight) {
          for (let x = 0; x < width && count < maxTiles; x += tileWidth) {
            writer.drawImage(pageIndex, {
              resourceName,
              x,
              y,
              width: tileWidth,
              height: tileHeight,
            });
            count += 1;
          }
        }
      } else {
        writer.drawImage(pageIndex, {
          resourceName,
          x: 0,
          y: 0,
          width,
          height,
        });
      }
    }
  }
  if (pageBorder && pageBorder.zOrder !== "front") {
    drawPageBorder(writer, pageIndex, width, height, pageBorder, pageSettings);
  }
  const watermark = design?.watermark;
  if (watermark?.kind === "text" && watermark.text) {
    writer.saveGraphicsState(pageIndex);
    writer.rotateAbout(
      pageIndex,
      width / 2,
      height / 2,
      watermark.rotation ?? -45,
    );
    writer.setOpacity(pageIndex, watermark.opacity ?? 0.25);
    writer.drawText(pageIndex, {
      x: width / 2,
      y: height / 2,
      text: watermark.text,
      fontSize: watermark.fontSize ?? 48,
      color: watermark.color ?? "#94a3b8",
    });
    writer.restoreGraphicsState(pageIndex);
  } else if (watermark?.kind === "image" && watermark.src && document) {
    const image = {
      src: watermark.src,
      width: 360,
      height: 180,
    };
    const resourceName = await registerPdfImageRun(writer, document, image);
    if (resourceName) {
      const scale = watermark.scale ?? 1;
      const imageWidth = image.width * scale;
      const imageHeight = image.height * scale;
      writer.saveGraphicsState(pageIndex);
      writer.rotateAbout(
        pageIndex,
        width / 2,
        height / 2,
        watermark.rotation ?? -45,
      );
      writer.setOpacity(pageIndex, watermark.opacity ?? 0.25);
      writer.drawImage(pageIndex, {
        resourceName,
        x: (width - imageWidth) / 2,
        y: (height - imageHeight) / 2,
        width: imageWidth,
        height: imageHeight,
      });
      writer.restoreGraphicsState(pageIndex);
    }
  }
}
