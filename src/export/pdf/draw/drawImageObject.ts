import type { EditorDocument, EditorImageRunData } from "@/core/model.js";
import { resolveOutlineDashPatternPt } from "@/core/lineDash.js";
import { registerPdfImageRun } from "@/export/pdf/images.js";
import type { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { OasisPdfPathSegment } from "@/export/pdf/writer/pdfTypes.js";
import { getPresetPathSegments } from "@/layoutProjection/presetGeometry.js";
import { addDrawingLinkAnnotation } from "./drawingLinkAnnotation.js";

function transformPath(
  segments: ReturnType<typeof getPresetPathSegments>,
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
): OasisPdfPathSegment[] {
  if (!rotation) return segments;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const radians = (rotation * Math.PI) / 180;
  const rotate = (px: number, py: number): { x: number; y: number } => ({
    x: cx + (px - cx) * Math.cos(radians) - (py - cy) * Math.sin(radians),
    y: cy + (px - cx) * Math.sin(radians) + (py - cy) * Math.cos(radians),
  });
  return segments.map((segment): OasisPdfPathSegment => {
    if (segment.type === "close") return segment;
    if (segment.type === "cubic") {
      const p1 = rotate(segment.x1, segment.y1);
      const p2 = rotate(segment.x2, segment.y2);
      const p = rotate(segment.x, segment.y);
      return {
        type: "cubic",
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        x: p.x,
        y: p.y,
      };
    }
    const p = rotate(segment.x, segment.y);
    return { type: segment.type, x: p.x, y: p.y };
  });
}

/**
 * Draws one image — inline or floating — onto a page: the XObject itself, then
 * its picture outline (`pic:spPr/a:ln`) if it has one. Shared by both call
 * sites so the two can never drift on border handling.
 *
 * The rect passed in is the displayed box, in points. Crop never changes it:
 * `drawImage` already clips the (enlarged) source to this same box, so the
 * outline hugs what the reader sees. Rotation is applied around the box centre,
 * mirroring `paintTextBox`.
 */
export async function drawImageObject(
  writer: OasisPdfWriter,
  pageIndex: number,
  document: EditorDocument,
  image: EditorImageRunData,
  x: number,
  y: number,
  width: number,
  height: number,
): Promise<void> {
  const resourceName = await registerPdfImageRun(writer, document, image);
  if (!resourceName) {
    writer.drawRect(pageIndex, {
      x,
      y,
      width,
      height,
      fill: "#f1f5f9",
      stroke: "#94a3b8",
      lineWidth: 0.75,
    });
    writer.drawLine(pageIndex, {
      x1: x,
      y1: y,
      x2: x + width,
      y2: y + height,
      stroke: "#94a3b8",
      lineWidth: 0.75,
    });
    writer.drawLine(pageIndex, {
      x1: x + width,
      y1: y,
      x2: x,
      y2: y + height,
      stroke: "#94a3b8",
      lineWidth: 0.75,
    });
    return;
  }
  const alt = image.decorative ? undefined : image.alt?.trim();
  const markedTag = image.decorative ? "Artifact" : alt ? "Figure" : undefined;
  if (markedTag) {
    writer.beginMarkedContent(
      pageIndex,
      markedTag,
      markedTag === "Figure" && alt ? { alt } : undefined,
    );
  }
  const sourceWidth = image.intrinsicWidth ?? image.width;
  const sourceHeight = image.intrinsicHeight ?? image.height;
  const clamp01 = (value: number): number =>
    Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const insetLeft = clamp01(image.fillRect?.left ?? 0) * width;
  const insetTop = clamp01(image.fillRect?.top ?? 0) * height;
  const insetRight = clamp01(image.fillRect?.right ?? 0) * width;
  const insetBottom = clamp01(image.fillRect?.bottom ?? 0) * height;
  const frameX = x + insetLeft;
  const frameY = y + insetTop;
  const frameWidth = Math.max(1e-4, width - insetLeft - insetRight);
  const frameHeight = Math.max(1e-4, height - insetTop - insetBottom);
  const hasFillRect = Boolean(image.fillRect);

  const transparency = image.transparency ?? 0;

  const shape = image.cropShape?.preset;
  const shapePath = shape
    ? transformPath(
        getPresetPathSegments(shape, x, y, width, height),
        x,
        y,
        width,
        height,
        image.rotation ?? 0,
      )
    : null;

  if (image.fillMode === "tile") {
    const tileScaleX =
      image.tile?.scaleX && image.tile.scaleX > 0 ? image.tile.scaleX : 1;
    const tileScaleY =
      image.tile?.scaleY && image.tile.scaleY > 0 ? image.tile.scaleY : 1;
    const tileWidth = Math.max(1, sourceWidth * tileScaleX);
    const tileHeight = Math.max(1, sourceHeight * tileScaleY);
    const align = image.tile?.alignment ?? "tl";
    const alignX =
      align === "t" || align === "ctr" || align === "b"
        ? (frameWidth - tileWidth) / 2
        : align === "tr" || align === "r" || align === "br"
          ? frameWidth - tileWidth
          : 0;
    const alignY =
      align === "l" || align === "ctr" || align === "r"
        ? (frameHeight - tileHeight) / 2
        : align === "bl" || align === "b" || align === "br"
          ? frameHeight - tileHeight
          : 0;
    const wrap = (value: number, period: number): number =>
      ((value % period) + period) % period;
    const startX =
      frameX + wrap(alignX + (image.tile?.offsetX ?? 0), tileWidth) - tileWidth;
    const startY =
      frameY +
      wrap(alignY + (image.tile?.offsetY ?? 0), tileHeight) -
      tileHeight;
    const flipTileX = image.tile?.flip === "x" || image.tile?.flip === "xy";
    const flipTileY = image.tile?.flip === "y" || image.tile?.flip === "xy";
    writer.saveGraphicsState(pageIndex);
    if (transparency > 0)
      writer.setOpacity(pageIndex, 1 - Math.min(1, transparency));
    if (image.rotation) {
      writer.rotateAbout(
        pageIndex,
        x + width / 2,
        y + height / 2,
        image.rotation,
      );
    }
    writer.clipRect(pageIndex, frameX, frameY, frameWidth, frameHeight);
    let count = 0;
    for (
      let ty = startY;
      ty < frameY + frameHeight && count < 4096;
      ty += tileHeight
    ) {
      for (
        let tx = startX;
        tx < frameX + frameWidth && count < 4096;
        tx += tileWidth
      ) {
        writer.drawImage(pageIndex, {
          resourceName,
          x: tx,
          y: ty,
          width: tileWidth,
          height: tileHeight,
          flipX: flipTileX,
          flipY: flipTileY,
        });
        count += 1;
      }
    }
    writer.restoreGraphicsState(pageIndex);
  } else {
    const sourceRatio = sourceWidth / Math.max(1, sourceHeight);
    const frameRatio = frameWidth / Math.max(1, frameHeight);
    let drawX = frameX;
    let drawY = frameY;
    let drawWidth = frameWidth;
    let drawHeight = frameHeight;
    if (image.cropFit === "fit" && sourceRatio > 0) {
      if (sourceRatio > frameRatio) {
        drawHeight = frameWidth / sourceRatio;
        drawY += (frameHeight - drawHeight) / 2;
      } else {
        drawWidth = frameHeight * sourceRatio;
        drawX += (frameWidth - drawWidth) / 2;
      }
    }

    const effectiveCrop =
      image.cropFit === "fill" && !image.crop
        ? ((): EditorImageRunData["crop"] => {
            if (sourceRatio > frameRatio) {
              const visible = frameRatio / sourceRatio;
              const trim = Math.max(0, (1 - visible) / 2);
              return { left: trim, right: trim };
            }
            if (sourceRatio < frameRatio) {
              const visible = sourceRatio / frameRatio;
              const trim = Math.max(0, (1 - visible) / 2);
              return { top: trim, bottom: trim };
            }
            return undefined;
          })()
        : image.crop;

    // Fit and fillRect place content inside an inset frame. When the frame is
    // rotated, the content must rotate around the outer frame centre as it does
    // on canvas; passing the smaller rectangle's rotation to drawImage would
    // incorrectly rotate around that rectangle's own centre.
    const rotateAroundFrame =
      (image.cropFit === "fit" || hasFillRect) && Boolean(image.rotation);
    if (shapePath) {
      writer.saveGraphicsState(pageIndex);
      writer.clipPath(pageIndex, shapePath);
    }
    if (rotateAroundFrame) {
      writer.saveGraphicsState(pageIndex);
      writer.rotateAbout(
        pageIndex,
        x + width / 2,
        y + height / 2,
        image.rotation ?? 0,
      );
    }
    if (hasFillRect) {
      writer.saveGraphicsState(pageIndex);
      writer.clipRect(pageIndex, frameX, frameY, frameWidth, frameHeight);
    }
    if (transparency > 0) writer.saveGraphicsState(pageIndex);
    if (transparency > 0)
      writer.setOpacity(pageIndex, 1 - Math.min(1, transparency));
    writer.drawImage(pageIndex, {
      resourceName,
      x: drawX,
      y: drawY,
      width: drawWidth,
      height: drawHeight,
      rotation: rotateAroundFrame ? undefined : image.rotation,
      crop: effectiveCrop,
      flipX: image.flipH,
      flipY: image.flipV,
    });
    if (transparency > 0) writer.restoreGraphicsState(pageIndex);
    if (hasFillRect) writer.restoreGraphicsState(pageIndex);
    if (rotateAroundFrame) writer.restoreGraphicsState(pageIndex);
    if (shapePath) writer.restoreGraphicsState(pageIndex);
  }

  if (!image.hidden) {
    addDrawingLinkAnnotation(
      writer,
      pageIndex,
      image.hyperlink,
      { x, y, width, height },
      image.rotation,
    );
  }

  const border = image.border;
  if (border) {
    const rotation = image.rotation;
    if (rotation && !shapePath) {
      writer.saveGraphicsState(pageIndex);
      writer.rotateAbout(pageIndex, x + width / 2, y + height / 2, rotation);
    }
    const lineWidthPt = border.widthPt ?? 1;
    const dashArray = resolveOutlineDashPatternPt({
      dash: border.dash,
      customDash: border.customDash,
      lineWidthPt,
    });
    const strokeStyle = {
      lineWidth: lineWidthPt,
      lineCap: border.cap,
      lineJoin: border.join,
      miterLimit:
        border.miterLimit ?? (border.join === "miter" ? 8 : undefined),
      ...(dashArray.length > 0 ? { dashArray } : {}),
    };
    if (shapePath) {
      writer.drawPath(pageIndex, {
        segments: shapePath,
        stroke: border.color,
        ...strokeStyle,
      });
    } else {
      writer.drawRect(pageIndex, {
        x,
        y,
        width,
        height,
        stroke: border.color,
        ...strokeStyle,
      });
    }
    if (rotation && !shapePath) {
      writer.restoreGraphicsState(pageIndex);
    }
  }
  if (markedTag) writer.endMarkedContent(pageIndex);
}
