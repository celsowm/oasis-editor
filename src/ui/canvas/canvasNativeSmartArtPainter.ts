import type {
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type { EditorThemeData } from "@/core/model/types/document.js";
import type { CachedSmartArtScene } from "@/ooxml/word/smartArtCachedScene.js";
import { layoutSmartArtCachedText } from "@/ooxml/word/smartArtCachedTextLayout.js";
import { resolveMetricCompatibleFamily } from "@/export/pdf/fonts/officeFontAssets.js";
import {
  resolveNativeSmartArtRun,
  resolveSmartArtCachedScene,
} from "@/ooxml/word/nativeSmartArtSource.js";
import type { EditorNativeSmartArtData } from "@/core/model.js";
import { layoutNativeSmartArt } from "@/ooxml/word/nativeSmartArtLayout.js";

import { smartArtPaint } from "@/ooxml/word/smartArtPalette.js";

export function paintNativeSmartArt(
  ctx: CanvasRenderingContext2D,
  diagram: EditorNativeSmartArtData,
  x: number,
  y: number,
  selectedNodeId?: string,
): void {
  const paint = smartArtPaint(diagram.model.palette);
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
    ctx.strokeStyle = paint.stroke;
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
      ctx.fillStyle = paint.fill;
      ctx.fill();
      ctx.strokeStyle = node.id === selectedNodeId ? "#f59e0b" : paint.stroke;
      ctx.lineWidth = node.id === selectedNodeId ? 3 : 1.5;
      ctx.stroke();
      ctx.fillStyle = paint.text;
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

/** Paint shapes in the source cache's z-order, including decorative shapes
 * that are not logical nodes. Text is clipped to its native box; transient
 * selection highlighting never changes the cached source or PDF output. */
export function paintCachedSmartArt(
  ctx: CanvasRenderingContext2D,
  scene: CachedSmartArtScene,
  x: number,
  y: number,
  selectedNodeId?: string,
): void {
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, scene.width, scene.height);
    ctx.clip();
    for (const shape of scene.shapes) {
      ctx.beginPath();
      for (const seg of shape.path) {
        switch (seg.type) {
          case "move":
            ctx.moveTo(seg.x, seg.y);
            break;
          case "line":
            ctx.lineTo(seg.x, seg.y);
            break;
          case "cubic":
            ctx.bezierCurveTo(seg.x1, seg.y1, seg.x2, seg.y2, seg.x, seg.y);
            break;
          case "close":
            ctx.closePath();
            break;
        }
      }
      if (shape.fill) {
        ctx.fillStyle = shape.fill;
        ctx.fill();
      }
      if (shape.stroke && shape.lineWidth > 0) {
        ctx.strokeStyle = shape.stroke;
        ctx.lineWidth = shape.lineWidth;
        ctx.stroke();
      }
      if (shape.text && shape.logicalId === selectedNodeId) {
        // Transient editor-only outline; the source cache and PDF painter
        // retain the original stroke and geometry.
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (shape.text && shape.text.box.width > 0 && shape.text.box.height > 0) {
        ctx.save();
        try {
          const b = shape.text.box;
          if (shape.text.rotation) {
            const cx = b.x + b.width / 2;
            const cy = b.y + b.height / 2;
            ctx.translate(cx, cy);
            ctx.rotate((shape.text.rotation * Math.PI) / 180);
            ctx.translate(-cx, -cy);
          }
          ctx.beginPath();
          ctx.rect(b.x, b.y, b.width, b.height);
          ctx.clip();
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";
          for (const label of layoutSmartArtCachedText(shape.text)) {
            ctx.fillStyle = label.color;
            ctx.font = `${label.italic ? "italic " : ""}${label.bold ? "bold " : ""}${label.size}px "${resolveMetricCompatibleFamily(label.family)}"`;
            ctx.fillText(label.text, label.x, label.baseline);
          }
        } finally {
          ctx.restore();
        }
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
  theme?: EditorThemeData,
  selectedNodeId?: string,
): boolean {
  const cached = resolveSmartArtCachedScene(source, run, theme);
  if (cached) {
    paintCachedSmartArt(ctx, cached, x, y, selectedNodeId);
    return true;
  }
  const diagram = resolveNativeSmartArtRun(source, run);
  if (!diagram) return false;
  try {
    paintNativeSmartArt(ctx, diagram, x, y);
    return true;
  } catch {
    return false;
  }
}
