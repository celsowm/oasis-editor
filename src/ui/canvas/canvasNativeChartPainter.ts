import type { EditorState } from "@/core/model.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import {
  layoutDecoratedChart,
  type ChartTextRole,
  type DecoratedChartScene,
} from "@/ooxml/word/nativeChartDecorations.js";
import type { ChartPrimitive } from "@/ooxml/word/nativeChartLayout.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { chartPreviewColor } from "@/ooxml/word/nativeChartPreviewStyle.js";

function font(role: ChartTextRole): string {
  return role === "title" ? "600 14px sans-serif" : "11px sans-serif";
}

function paintPrimitive(
  ctx: CanvasRenderingContext2D,
  primitive: ChartPrimitive,
): void {
  const color = chartPreviewColor(
    primitive.series,
    primitive.kind === "sector" ? primitive.point : undefined,
  );
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  switch (primitive.kind) {
    case "rect": {
      const b = primitive.box;
      ctx.fillRect(b.x, b.y, b.width, b.height);
      break;
    }
    case "line":
      ctx.beginPath();
      ctx.moveTo(primitive.from.x, primitive.from.y);
      ctx.lineTo(primitive.to.x, primitive.to.y);
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    case "marker":
      ctx.beginPath();
      ctx.arc(
        primitive.center.x,
        primitive.center.y,
        primitive.radius,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      break;
    case "sector": {
      const { center, radius, innerRadius, startAngle, endAngle } = primitive;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, startAngle, endAngle);
      if (innerRadius > 0) {
        ctx.arc(center.x, center.y, innerRadius, endAngle, startAngle, true);
      } else {
        ctx.lineTo(center.x, center.y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}

/** Paint only the shared scene, in chart-local CSS pixels. */
export function paintNativeChartScene(
  ctx: CanvasRenderingContext2D,
  scene: DecoratedChartScene,
  x: number,
  y: number,
): void {
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, scene.bounds.width, scene.bounds.height);
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, scene.bounds.width, scene.bounds.height);
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    for (const rule of scene.rules) {
      if (rule.kind !== "grid") continue;
      ctx.strokeStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.moveTo(rule.from.x, rule.from.y);
      ctx.lineTo(rule.to.x, rule.to.y);
      ctx.stroke();
    }
    ctx.save();
    try {
      const plot = scene.plot;
      ctx.beginPath();
      ctx.rect(plot.x, plot.y, plot.width, plot.height);
      ctx.clip();
      for (const primitive of scene.primitives) {
        paintPrimitive(ctx, primitive);
      }
    } finally {
      ctx.restore();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#64748b";
    for (const rule of scene.rules) {
      if (rule.kind !== "axis") continue;
      ctx.beginPath();
      ctx.moveTo(rule.from.x, rule.from.y);
      ctx.lineTo(rule.to.x, rule.to.y);
      ctx.stroke();
    }
    for (const key of scene.legendKeys) {
      ctx.fillStyle = chartPreviewColor(key.series, key.point);
      ctx.fillRect(key.box.x, key.box.y, key.box.width, key.box.height);
    }
    ctx.fillStyle = "#1e293b";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const text of scene.textRuns) {
      ctx.font = font(text.role);
      ctx.fillText(text.text, text.box.x, text.baseline);
    }
  } finally {
    ctx.restore();
  }
}

/**
 * Read-only preview. Unsupported/ambiguous source graphs, anchors and
 * unmeasurable scenes retain the original opaque placeholder.
 */
export function tryPaintNativeChart(
  ctx: CanvasRenderingContext2D,
  state: EditorState,
  run: EditorOpaqueRunData,
  rect: { left: number; top: number; width: number; height: number },
): boolean {
  const resolved = resolveNativeChartRun(state.document.sourcePackage, run);
  if (resolved.kind !== "projected") return false;
  ctx.save();
  try {
    const layout = layoutDecoratedChart(
      resolved.object.chart,
      rect.width,
      rect.height,
      {
        measure(text, role) {
          ctx.font = font(role);
          const m = ctx.measureText(text);
          const size = role === "title" ? 14 : 11;
          return {
            width: m.width,
            ascent: size * 0.8,
            descent: size * 0.2,
          };
        },
      },
    );
    if (layout.kind !== "scene") return false;
    paintNativeChartScene(ctx, layout.scene, rect.left, rect.top);
    return true;
  } catch {
    return false;
  } finally {
    ctx.restore();
  }
}
