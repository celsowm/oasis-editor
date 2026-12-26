import type {
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import { resolveNativeSmartArtRun } from "@/ooxml/word/nativeSmartArtSource.js";
import type { EditorNativeSmartArtData } from "@/core/model.js";
import {
  layoutNativeSmartArt,
  SMARTART_PAINT,
} from "@/ooxml/word/nativeSmartArtLayout.js";

export function paintNativeSmartArt(
  ctx: CanvasRenderingContext2D,
  diagram: EditorNativeSmartArtData,
  x: number,
  y: number,
  selectedNodeId?: string,
): void {
  const scene = layoutNativeSmartArt(
    diagram.model,
    diagram.width,
    diagram.height,
  );
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, scene.width, scene.height);
    ctx.clip();
    ctx.strokeStyle = SMARTART_PAINT.stroke;
    ctx.lineWidth = 1.5;
    for (const { points } of scene.connectors) {
      ctx.beginPath();
      points.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.stroke();
    }
    for (const node of scene.nodes) {
      ctx.beginPath();
      node.polygon.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
      );
      ctx.closePath();
      ctx.fillStyle = SMARTART_PAINT.fill;
      ctx.fill();
      ctx.strokeStyle =
        node.id === selectedNodeId ? "#f59e0b" : SMARTART_PAINT.stroke;
      ctx.lineWidth = node.id === selectedNodeId ? 3 : 1.5;
      ctx.stroke();
      ctx.fillStyle = SMARTART_PAINT.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      for (const label of node.label) {
        ctx.font = `${label.size}px Arial`;
        ctx.fillText(label.text, label.x, label.baseline);
      }
    }
  } finally {
    ctx.restore();
  }
}

/** Render a supported imported diagram without converting its source run. */
export function tryPaintImportedSmartArt(
  ctx: CanvasRenderingContext2D,
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  x: number,
  y: number,
): boolean {
  const diagram = resolveNativeSmartArtRun(source, run);
  if (!diagram) return false;
  try {
    paintNativeSmartArt(ctx, diagram, x, y);
    return true;
  } catch {
    return false;
  }
}
