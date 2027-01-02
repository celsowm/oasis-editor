import type {
  EditorDocument,
  EditorLayoutLine,
  EditorPageSettings,
  EditorSignatureLineRunData,
  EditorState,
} from "@/core/model.js";
import {
  getSignatureLineFloatingGeometry,
  resolveFloatingObjectRect,
} from "@/layoutProjection/floatingObjects.js";
import {
  resolveInlineSignatureLineRect,
  resolveSignatureLinePlaceholderGeometry,
  resolveSignatureLinePreviewSource,
  type SignatureLineRect,
} from "@/layoutProjection/signatureLine.js";
import { DEG_TO_RAD } from "../canvasBorders.js";
import { getCachedCanvasImage } from "../canvasImageCache.js";

function applyRotation(
  ctx: CanvasRenderingContext2D,
  rect: SignatureLineRect,
  rotation: number | undefined,
): void {
  if (!rotation) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  ctx.translate(cx, cy);
  ctx.rotate(rotation * DEG_TO_RAD);
  ctx.translate(-cx, -cy);
}

function drawPlaceholder(
  ctx: CanvasRenderingContext2D,
  rect: SignatureLineRect,
  rotation: number | undefined,
): void {
  const geometry = resolveSignatureLinePlaceholderGeometry(rect);
  ctx.save();
  applyRotation(ctx, rect, rotation);
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1;
  ctx.strokeRect(
    geometry.border.left,
    geometry.border.top,
    geometry.border.width,
    geometry.border.height,
  );
  ctx.fillStyle = "#334155";
  ctx.fillRect(
    geometry.baseline.x1,
    geometry.baseline.y1 - 0.5,
    Math.max(1, geometry.baseline.x2 - geometry.baseline.x1),
    1,
  );
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(geometry.markA.x1, geometry.markA.y1);
  ctx.lineTo(geometry.markA.x2, geometry.markA.y2);
  ctx.moveTo(geometry.markB.x1, geometry.markB.y1);
  ctx.lineTo(geometry.markB.x2, geometry.markB.y2);
  ctx.stroke();
  ctx.restore();
}

/** Paint a signature line preview image, or its deterministic placeholder. */
export function paintSignatureLine(
  ctx: CanvasRenderingContext2D,
  document: Pick<EditorDocument, "assets"> | undefined,
  data: EditorSignatureLineRunData,
  rect: SignatureLineRect,
  onUpdate: () => void,
): void {
  const src = resolveSignatureLinePreviewSource(document, data);
  if (src) {
    const img = getCachedCanvasImage(src, onUpdate);
    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      applyRotation(ctx, rect, data.rotation);
      ctx.drawImage(img, rect.left, rect.top, rect.width, rect.height);
      ctx.restore();
      return;
    }
  }
  drawPlaceholder(ctx, rect, data.rotation);
}

export function drawInlineSignatureLineFragment(options: {
  ctx: CanvasRenderingContext2D;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  state: EditorState;
  originX: number;
  originY: number;
  onUpdate: () => void;
}): boolean {
  const { ctx, line, fragment, state, originX, originY, onUpdate } = options;
  const data = fragment.signatureLine;
  if (!data || data.floating) return false;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  if (!slot) return false;
  const rect = resolveInlineSignatureLineRect({
    line,
    slotLeft: slot.left,
    originX,
    originY,
    width: data.width,
    height: data.height,
  });
  paintSignatureLine(ctx, state.document, data, rect, onUpdate);
  return true;
}

export interface FloatingSignatureLineParagraphContext {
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
  cellBounds?: { left: number; right: number };
}

export function drawFloatingSignatureLineFragmentForParagraph(options: {
  context: FloatingSignatureLineParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  layer: "behind" | "front";
}): void {
  const { context, line, fragment } = options;
  const data = fragment.signatureLine;
  if (!data?.floating) return;
  const isBehind = Boolean(data.floating.behindDoc);
  if ((options.layer === "behind") !== isBehind) return;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const rect = resolveFloatingObjectRect({
    object: getSignatureLineFloatingGeometry(data),
    pageSettings: context.pageSettings,
    contentLeft: context.contentLeft,
    contentTop: context.contentTop,
    contentWidth: context.contentWidth,
    paragraphTop: context.paragraphTop,
    lineTop: context.paragraphTop + line.top,
    anchorLeft: context.contentLeft + (slot?.left ?? 0),
    pageIndex: context.pageIndex ?? 0,
    mirrorMargins: context.mirrorMargins,
    cellBounds: context.cellBounds,
  });
  paintSignatureLine(
    context.ctx,
    context.state.document,
    data,
    { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
    context.onUpdate,
  );
}
