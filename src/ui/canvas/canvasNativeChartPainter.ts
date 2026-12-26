import type {
  EditorNativeChartData,
  EditorState,
  EditorThemeData,
} from "@/core/model.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import {
  layoutDecoratedChart,
  type ChartTextRole,
  type DecoratedChartScene,
  type ResolvedChartStyle,
} from "@/ooxml/word/nativeChartDecorations.js";
import type { ChartPrimitive } from "@/ooxml/word/nativeChartLayout.js";
import { resolveNativeChartPreviewModel } from "@/core/commands/nativeChartData.js";
import {
  chartPreviewLegendKeyPaint,
  chartPreviewPrimitivePaint,
  measureChartPreviewText,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";

function fontFor(
  style: ResolvedChartStyle | undefined,
  role: ChartTextRole,
): string {
  const weight =
    role === "title" ? "700" : role === "dataLabel" ? "600" : "400";
  const family = style?.fontFor(role) ?? "Arial";
  const size = role === "title" ? 14 : role === "dataLabel" ? 10 : 11;
  return `${weight} ${size}px ${family}`;
}

function paintPrimitive(
  ctx: CanvasRenderingContext2D,
  primitive: ChartPrimitive,
  style: ResolvedChartStyle | undefined,
): void {
  const paint = chartPreviewPrimitivePaint(primitive, style);
  const explicitStroke =
    primitive.strokeColor !== undefined ||
    primitive.strokeShade !== undefined ||
    primitive.strokeWidth !== undefined;
  const applyStroke = (): boolean => {
    if (!paint.stroke) return false;
    ctx.strokeStyle = paint.stroke;
    ctx.lineWidth = paint.strokeWidth;
    return true;
  };
  const applyFill = (): boolean => {
    if (!paint.fill) return false;
    ctx.fillStyle = paint.fill;
    return true;
  };
  switch (primitive.kind) {
    case "rect": {
      const b = primitive.box;
      if (applyFill()) ctx.fillRect(b.x, b.y, b.width, b.height);
      if (explicitStroke && applyStroke()) {
        ctx.beginPath();
        ctx.rect(b.x, b.y, b.width, b.height);
        ctx.stroke();
      }
      break;
    }
    case "line":
      if (!applyStroke()) break;
      ctx.beginPath();
      ctx.moveTo(primitive.from.x, primitive.from.y);
      ctx.lineTo(primitive.to.x, primitive.to.y);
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
      if (applyFill()) ctx.fill();
      if (explicitStroke && applyStroke()) ctx.stroke();
      break;
    }
    case "marker": {
      const shape = primitive.shape ?? "circle";
      ctx.beginPath();
      if (shape === "diamond") {
        const { center, radius } = primitive;
        ctx.moveTo(center.x, center.y - radius);
        ctx.lineTo(center.x + radius, center.y);
        ctx.lineTo(center.x, center.y + radius);
        ctx.lineTo(center.x - radius, center.y);
        ctx.closePath();
      } else if (shape === "x") {
        const { center, radius } = primitive;
        ctx.moveTo(center.x - radius, center.y - radius);
        ctx.lineTo(center.x + radius, center.y + radius);
        ctx.moveTo(center.x + radius, center.y - radius);
        ctx.lineTo(center.x - radius, center.y + radius);
      } else {
        ctx.arc(
          primitive.center.x,
          primitive.center.y,
          primitive.radius,
          0,
          Math.PI * 2,
        );
      }
      if (shape !== "x" && applyFill()) ctx.fill();
      if (explicitStroke && applyStroke()) ctx.stroke();
      break;
    }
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
      if (applyFill()) ctx.fill();
      if (explicitStroke && applyStroke()) ctx.stroke();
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
  const style = scene.style;
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, scene.bounds.width, scene.bounds.height);
    ctx.clip();
    ctx.fillStyle = style?.paperColor ?? "#ffffff";
    ctx.fillRect(0, 0, scene.bounds.width, scene.bounds.height);
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    for (const rule of scene.rules) {
      if (rule.kind !== "grid") continue;
      ctx.strokeStyle = style?.gridColor ?? "#e2e8f0";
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
        paintPrimitive(ctx, primitive, style);
      }
    } finally {
      ctx.restore();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = style?.axisColor ?? "#64748b";
    for (const rule of scene.rules) {
      if (rule.kind !== "axis") continue;
      ctx.beginPath();
      ctx.moveTo(rule.from.x, rule.from.y);
      ctx.lineTo(rule.to.x, rule.to.y);
      ctx.stroke();
    }
    for (const key of scene.legendKeys) {
      const paint = chartPreviewLegendKeyPaint(key, style);
      if (paint.fill) {
        ctx.fillStyle = paint.fill;
        ctx.fillRect(key.box.x, key.box.y, key.box.width, key.box.height);
      }
      if (paint.stroke) {
        ctx.strokeStyle = paint.stroke;
        ctx.lineWidth = paint.strokeWidth;
        ctx.beginPath();
        ctx.rect(key.box.x, key.box.y, key.box.width, key.box.height);
        ctx.stroke();
      }
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const text of scene.textRuns) {
      ctx.fillStyle = text.inside ? "#ffffff" : (style?.textColor ?? "#1e293b");
      ctx.font = fontFor(style, text.role);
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
  theme?: EditorThemeData | undefined,
): boolean {
  try {
    const style = resolveChartStyle(theme, chart.model);
    const layout = layoutDecoratedChart(chart.model, rect.width, rect.height, {
      measure: (text, role) => measureChartPreviewText(text, role, style),
      style,
    });
    if (layout.kind !== "scene") return false;
    paintNativeChartScene(ctx, layout.scene, rect.left, rect.top);
    return true;
  } catch {
    return false;
  }
}

/** Read-only preview. Unsupported/ambiguous source graphs, anchors and
 * unmeasurable scenes retain the original opaque placeholder.
 */
export function tryPaintNativeChart(
  ctx: CanvasRenderingContext2D,
  state: EditorState,
  run: EditorOpaqueRunData,
  rect: { left: number; top: number; width: number; height: number },
  paragraphId?: string,
): boolean {
  const model = paragraphId
    ? resolveNativeChartPreviewModel(state.document, paragraphId, run)
    : undefined;
  if (!model) return false;
  const theme = state.document.design?.themeData;
  const style = resolveChartStyle(theme, model);
  ctx.save();
  try {
    const layout = layoutDecoratedChart(model, rect.width, rect.height, {
      measure: (text, role) => measureChartPreviewText(text, role, style),
      style,
    });
    if (layout.kind !== "scene") return false;
    paintNativeChartScene(ctx, layout.scene, rect.left, rect.top);
    return true;
  } catch {
    return false;
  } finally {
    ctx.restore();
  }
}
