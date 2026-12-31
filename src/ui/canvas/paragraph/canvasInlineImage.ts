import type {
  EditorImageBorder,
  EditorImageRunData,
  EditorLayoutLine,
  EditorPageSettings,
  EditorState,
  EditorCaretSlot,
} from "@/core/model.js";
import { resolveImageSrc } from "@/core/model.js";
import { PX_PER_POINT } from "@/core/units.js";
import {
  getImageFloatingGeometry,
  resolveFloatingObjectRect,
} from "@/layoutProjection/floatingObjects.js";
import { DEG_TO_RAD } from "../canvasBorders.js";
import { getCachedCanvasImage } from "../canvasImageCache.js";
import { resolveInlineObjectRect } from "../canvasInlineReaders.js";
import { buildPresetPath } from "../presetGeometry.js";
import { applyCanvasOutlineStyle } from "../canvasOutlineStyle.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "../dragPreview.js";

function isMissingImage(image: EditorImageRunData): boolean {
  return image.missing === true || (!image.src && !image.linkedSrc);
}

function drawMissingImagePlaceholder(
  ctx: CanvasRenderingContext2D,
  image: EditorImageRunData,
  x: number,
  y: number,
): void {
  const width = Math.max(1, image.width);
  const height = Math.max(1, image.height);
  ctx.save();
  ctx.fillStyle = "#f1f5f9";
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, width, height);
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + width - 1, y + height - 1);
  ctx.moveTo(x + width - 1, y + 1);
  ctx.lineTo(x + 1, y + height - 1);
  ctx.stroke();
  const label = image.alt?.trim();
  if (label && width > 24 && height > 16) {
    ctx.fillStyle = "#475569";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label.slice(0, 80), x + width / 2, y + height / 2, width - 8);
  }
  ctx.restore();
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value > 1 ? 1 : value;
}

/**
 * Strokes the picture outline (`pic:spPr/a:ln`) around the displayed box. The
 * stroke is centred on the edge and overflows by half its width, exactly like
 * Word — the layout box is never grown to accommodate it.
 *
 * Crop and tiling are irrelevant here: they change what fills the box, not the
 * box. Flips are deliberately left out of the transform too — a rectangle is
 * flip-symmetric, and `scale(-1, …)` would only reverse the dash phase.
 */
function strokeImageBorder(
  ctx: CanvasRenderingContext2D,
  border: EditorImageBorder,
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number | undefined,
  borderShape: string | undefined,
): void {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  if (rotation) ctx.rotate(rotation * DEG_TO_RAD);
  ctx.strokeStyle = border.color;
  const lineWidthPt = border.widthPt ?? 1;
  ctx.lineWidth = Math.max(1, lineWidthPt * PX_PER_POINT);
  applyCanvasOutlineStyle(ctx, border, lineWidthPt);
  if (borderShape) {
    ctx.stroke(
      buildPresetPath(borderShape, -width / 2, -height / 2, width, height),
    );
  } else {
    ctx.strokeRect(-width / 2, -height / 2, width, height);
  }
  ctx.restore();
}

/**
 * Draw an inline image fragment, honoring crop (`a:srcRect`), rotation
 * (`a:xfrm/@rot`), horizontal/vertical flips and the picture outline.
 */
export function drawImageFragment(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { naturalWidth: number; naturalHeight: number },
  image: EditorImageRunData,
  x: number,
  y: number,
): void {
  drawImageContent(ctx, img, image, x, y);
  if (image.border) {
    strokeImageBorder(
      ctx,
      image.border,
      x,
      y,
      image.width,
      image.height,
      image.rotation,
      image.cropShape?.preset,
    );
  }
}

function drawImageContent(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { naturalWidth: number; naturalHeight: number },
  image: EditorImageRunData,
  x: number,
  y: number,
): void {
  const { width, height, crop, fillMode, rotation, flipH, flipV } = image;
  const hasTransform = Boolean(rotation) || Boolean(flipH) || Boolean(flipV);
  const alpha =
    image.transparency !== undefined ? 1 - clamp01(image.transparency) : 1;

  const insetLeft = clamp01(image.fillRect?.left ?? 0) * width;
  const insetTop = clamp01(image.fillRect?.top ?? 0) * height;
  const insetRight = clamp01(image.fillRect?.right ?? 0) * width;
  const insetBottom = clamp01(image.fillRect?.bottom ?? 0) * height;
  const frameX = x + insetLeft;
  const frameY = y + insetTop;
  const frameWidth = Math.max(1, width - insetLeft - insetRight);
  const frameHeight = Math.max(1, height - insetTop - insetBottom);

  const sourceRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const frameRatio = frameWidth / Math.max(1, frameHeight);
  let dx = 0;
  let dy = 0;
  let dw = frameWidth;
  let dh = frameHeight;
  if (image.cropFit === "fit" && sourceRatio > 0) {
    if (sourceRatio > frameRatio) {
      dh = frameWidth / sourceRatio;
      dy = (frameHeight - dh) / 2;
    } else {
      dw = frameHeight * sourceRatio;
      dx = (frameWidth - dw) / 2;
    }
  }

  if (fillMode === "tile") {
    const tileScaleX =
      image.tile?.scaleX && image.tile.scaleX > 0 ? image.tile.scaleX : 1;
    const tileScaleY =
      image.tile?.scaleY && image.tile.scaleY > 0 ? image.tile.scaleY : 1;
    const tileWidth = Math.max(1, img.naturalWidth * tileScaleX);
    const tileHeight = Math.max(1, img.naturalHeight * tileScaleY);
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
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (hasTransform) {
      ctx.translate(x + width / 2, y + height / 2);
      if (rotation) ctx.rotate(rotation * DEG_TO_RAD);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.translate(-(x + width / 2), -(y + height / 2));
    }
    ctx.beginPath();
    ctx.rect(frameX, frameY, frameWidth, frameHeight);
    ctx.clip();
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
        ctx.save();
        ctx.translate(tx + tileWidth / 2, ty + tileHeight / 2);
        ctx.scale(flipTileX ? -1 : 1, flipTileY ? -1 : 1);
        ctx.drawImage(
          img,
          0,
          0,
          img.naturalWidth,
          img.naturalHeight,
          -tileWidth / 2,
          -tileHeight / 2,
          tileWidth,
          tileHeight,
        );
        ctx.restore();
        count += 1;
      }
    }
    ctx.restore();
    return;
  }

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (crop) {
    const left = clamp01(crop.left ?? 0);
    const top = clamp01(crop.top ?? 0);
    const right = clamp01(crop.right ?? 0);
    const bottom = clamp01(crop.bottom ?? 0);
    if (left + right < 1 && top + bottom < 1) {
      sx = left * img.naturalWidth;
      sy = top * img.naturalHeight;
      sw = (1 - left - right) * img.naturalWidth;
      sh = (1 - top - bottom) * img.naturalHeight;
    }
  }

  const hasShape = Boolean(image.cropShape?.preset);
  if (!hasTransform && !hasShape) {
    if (alpha < 1) {
      ctx.save();
      ctx.globalAlpha = alpha;
    }
    if (image.fillRect) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(frameX, frameY, frameWidth, frameHeight);
      ctx.clip();
      ctx.drawImage(img, sx, sy, sw, sh, frameX + dx, frameY + dy, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(img, sx, sy, sw, sh, frameX + dx, frameY + dy, dw, dh);
    }
    if (alpha < 1) ctx.restore();
    return;
  }

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  ctx.translate(x + width / 2, y + height / 2);
  if (rotation) ctx.rotate(rotation * DEG_TO_RAD);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  if (hasShape) {
    ctx.clip(
      buildPresetPath(
        image.cropShape!.preset,
        -width / 2,
        -height / 2,
        width,
        height,
      ),
    );
  }
  if (image.fillRect) {
    ctx.beginPath();
    ctx.rect(
      -width / 2 + insetLeft,
      -height / 2 + insetTop,
      frameWidth,
      frameHeight,
    );
    ctx.clip();
  }
  ctx.drawImage(
    img,
    sx,
    sy,
    sw,
    sh,
    -width / 2 + insetLeft + dx,
    -height / 2 + insetTop + dy,
    dw,
    dh,
  );
  ctx.restore();
}

/**
 * Draws the floating images anchored within a paragraph (behind or front layer).
 */
export interface FloatingImageParagraphContext {
  ctx: CanvasRenderingContext2D;
  state: EditorState;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  onUpdate: () => void;
  pageIndex?: number;
  mirrorMargins?: boolean;
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore;
  cellBounds?: { left: number; right: number };
}

export function drawFloatingImageFragmentForParagraph(options: {
  context: FloatingImageParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  layer: "behind" | "front";
}): void {
  const {
    ctx,
    state,
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    onUpdate,
    pageIndex = 0,
    mirrorMargins = false,
    cellBounds,
  } = options.context;
  const { line, fragment } = options;
  const image = fragment.image;
  if (!image?.floating || image.hidden) return;
  const isBehind = Boolean(image.floating.behindDoc);
  if ((options.layer === "behind") !== isBehind) return;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const anchorLeft = contentLeft + (slot?.left ?? 0);
  const lineTop = paragraphTop + line.top;
  const rect = resolveFloatingObjectRect({
    object: getImageFloatingGeometry(image),
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    lineTop,
    anchorLeft,
    pageIndex,
    mirrorMargins,
    cellBounds,
  });
  const drawnImage =
    rect.width !== image.width || rect.height !== image.height
      ? { ...image, width: rect.width, height: rect.height }
      : image;
  if (isMissingImage(image)) {
    drawMissingImagePlaceholder(ctx, drawnImage, rect.x, rect.y);
    return;
  }
  const src = resolveImageSrc(state.document, image.src);
  const img = getCachedCanvasImage(src, onUpdate);
  if (img.complete && img.naturalWidth > 0) {
    // OT-03: during a transient preview the painted image follows the
    // gesture (move delta, resize frame, or rotation) while canonical
    // state stays at the gesture origin.
    const preview = (
      options.context.dragPreviewStore ?? defaultDragPreviewStore()
    ).for(fragment.paragraphId, fragment.startOffset);
    if (preview?.frame) {
      // Engine 3.0: place by center + space-invariant delta, not by the
      // absolute frame (surface-content coords would paint page ≥2
      // previews a full page pitch away from the object).
      drawImageFragment(
        ctx,
        img,
        {
          ...drawnImage,
          width: preview.frame.width,
          height: preview.frame.height,
          rotation: preview.rotation ?? image.rotation,
        },
        rect.x + rect.width / 2 + preview.dx - preview.frame.width / 2,
        rect.y + rect.height / 2 + preview.dy - preview.frame.height / 2,
      );
    } else if (preview) {
      drawImageFragment(
        ctx,
        img,
        preview.rotation === undefined
          ? drawnImage
          : { ...drawnImage, rotation: preview.rotation },
        rect.x + preview.dx,
        rect.y + preview.dy,
      );
    } else {
      drawImageFragment(ctx, img, drawnImage, rect.x, rect.y);
    }
  }
}

export function drawFloatingImagesForParagraph(options: {
  ctx: CanvasRenderingContext2D;
  paragraphLines: EditorLayoutLine[];
  state: EditorState;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  onUpdate: () => void;
  layer: "behind" | "front";
  pageIndex?: number;
  mirrorMargins?: boolean;
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore;
  cellBounds?: { left: number; right: number };
}): void {
  const context: FloatingImageParagraphContext = {
    ctx: options.ctx,
    state: options.state,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    onUpdate: options.onUpdate,
    pageIndex: options.pageIndex,
    mirrorMargins: options.mirrorMargins,
    dragPreviewStore: options.dragPreviewStore,
    cellBounds: options.cellBounds,
  };
  for (const line of options.paragraphLines) {
    for (const fragment of line.fragments) {
      drawFloatingImageFragmentForParagraph({
        context,
        line,
        fragment,
        layer: options.layer,
      });
    }
  }
}

export function drawInlineImageFragment(
  ctx: CanvasRenderingContext2D,
  line: EditorLayoutLine,
  fragment: EditorLayoutLine["fragments"][number],
  state: EditorState,
  originX: number,
  originY: number,
  onUpdate: () => void,
): boolean {
  if (!fragment.image || fragment.image.floating) return false;
  if (fragment.image.hidden) return true;
  const slotByOffset = new Map(
    line.slots.map(
      (slot): readonly [number, EditorCaretSlot] =>
        [slot.offset, slot] as const,
    ),
  );
  const slot = slotByOffset.get(fragment.startOffset);
  if (!slot) return false;
  if (isMissingImage(fragment.image)) {
    const rect = resolveInlineObjectRect({
      originLeft: originX,
      originTop: originY,
      lineTop: line.top,
      lineHeight: line.height,
      slotLeft: slot.left,
      objectWidth: fragment.image.width,
      objectHeight: fragment.image.height,
    });
    drawMissingImagePlaceholder(ctx, fragment.image, rect.left, rect.top);
    return true;
  }
  const src = resolveImageSrc(state.document, fragment.image.src);
  const img = getCachedCanvasImage(src, onUpdate);
  if (img.complete && img.naturalWidth > 0) {
    const rect = resolveInlineObjectRect({
      originLeft: originX,
      originTop: originY,
      lineTop: line.top,
      lineHeight: line.height,
      slotLeft: slot.left,
      objectWidth: fragment.image.width,
      objectHeight: fragment.image.height,
    });
    drawImageFragment(ctx, img, fragment.image, rect.left, rect.top);
  }
  return true;
}
