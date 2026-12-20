import type { EditorNativeChartData, EditorState } from "@/core/model.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import {
  layoutDecoratedChart,
  type ChartTextRole,
  type DecoratedChartScene,
} from "@/ooxml/word/nativeChartDecorations.js";
import type { ChartPrimitive } from "@/ooxml/word/nativeChartLayout.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import {
  chartPreviewColor,
  chartPreviewFontSize,
  measureChartPreviewText,
} from "@/ooxml/word/nativeChartPreviewStyle.js";

function font(role: ChartTextRole): string {
  const weight =
    role === "title" ? "700" : role === "dataLabel" ? "600" : "400";
  return `${weight} ${chartPreviewFontSize(role)}px Arimo, Arial, sans-serif`;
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
    case "polygon": {
      if (primitive.points.length < 3) break;
      ctx.beginPath();
      ctx.moveTo(primitive.points[0]!.x, primitive.points[0]!.y);
      for (const point of primitive.points.slice(1)) {
        ctx.lineTo(point.x, point.y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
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
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const text of scene.textRuns) {
      ctx.fillStyle = text.inside ? "#ffffff" : "#1e293b";
      ctx.font = font(text.role);
      ctx.fillText(text.text, text.box.x, text.baseline);
    }
  } finally {
    ctx.restore();
  }
}

/** Paint an authored inline native chart from its model data. */
export function paintAuthoredNativeChart(
  ctx: CanvasRenderingContext2D,
  chart: EditorNativeChartData,
  rect: { left: number; top: number; width: number; height: number },
): boolean {
  try {
    const layout = layoutDecoratedChart(chart.model, rect.width, rect.height, {
      measure: measureChartPreviewText,
    });
    if (layout.kind !== "scene") return false;
    paintNativeChartScene(ctx, layout.scene, rect.left, rect.top);
    return true;
  } catch {
    return false;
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
        measure: measureChartPreviewText,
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
