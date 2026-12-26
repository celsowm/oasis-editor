import type {
  EditorDocument,
  EditorNativeChartData,
  EditorThemeData,
} from "@/core/model.js";
import type { EditorOpaqueRunData } from "@/core/model/types/nodes.js";
import type {
  OasisPdfPathSegment,
  OasisPdfWriter,
} from "@/export/pdf/OasisPdfWriter.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { pxToPt } from "@/export/pdf/units.js";
import {
  layoutDecoratedChart,
  type DecoratedChartScene,
} from "@/ooxml/word/nativeChartDecorations.js";
import type {
  ChartPrimitive,
  ChartXY,
} from "@/ooxml/word/nativeChartLayout.js";
import { resolveNativeChartPreviewModel } from "@/core/commands/nativeChartData.js";
import {
  chartPreviewFontSize,
  chartPreviewLegendKeyPaint,
  chartPreviewPrimitivePaint,
  measureChartPreviewText,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";

/** Approximate circular arcs with cubic Beziers spanning at most 90 degrees. */
function appendArc(
  segments: OasisPdfPathSegment[],
  center: ChartXY,
  radius: number,
  start: number,
  end: number,
  connect: "move" | "line",
): void {
  const point = (angle: number): ChartXY => ({
    x: center.x + radius * Math.cos(angle),
    y: center.y + radius * Math.sin(angle),
  });
  segments.push({ type: connect, ...point(start) });
  const count = Math.max(1, Math.ceil(Math.abs(end - start) / (Math.PI / 2)));
  for (let i = 0; i < count; i += 1) {
    const a = start + ((end - start) * i) / count;
    const b = start + ((end - start) * (i + 1)) / count;
    const p = point(a);
    const q = point(b);
    const k = (4 / 3) * Math.tan((b - a) / 4) * radius;
    segments.push({
      type: "cubic",
      x1: p.x - k * Math.sin(a),
      y1: p.y + k * Math.cos(a),
      x2: q.x + k * Math.sin(b),
      y2: q.y - k * Math.cos(b),
      ...q,
    });
  }
}

/** Local pixel path; inner annular edge uses the opposite winding. */
export function chartRadialPath(
  primitive: Extract<ChartPrimitive, { kind: "marker" | "sector" }>,
): OasisPdfPathSegment[] {
  const segments: OasisPdfPathSegment[] = [];
  if (primitive.kind === "marker") {
    const shape = primitive.shape ?? "circle";
    const { center, radius } = primitive;
    if (shape === "diamond") {
      segments.push(
        { type: "move", x: center.x, y: center.y - radius },
        { type: "line", x: center.x + radius, y: center.y },
        { type: "line", x: center.x, y: center.y + radius },
        { type: "line", x: center.x - radius, y: center.y },
        { type: "close" },
      );
      return segments;
    }
    if (shape === "x") {
      segments.push(
        {
          type: "move",
          x: center.x - radius,
          y: center.y - radius,
        },
        { type: "line", x: center.x + radius, y: center.y + radius },
        { type: "move", x: center.x + radius, y: center.y - radius },
        { type: "line", x: center.x - radius, y: center.y + radius },
      );
      return segments;
    }
    appendArc(
      segments,
      primitive.center,
      primitive.radius,
      0,
      Math.PI * 2,
      "move",
    );
  } else {
    const { center, radius, innerRadius, startAngle, endAngle } = primitive;
    appendArc(segments, center, radius, startAngle, endAngle, "move");
    if (innerRadius > 0) {
      appendArc(segments, center, innerRadius, endAngle, startAngle, "line");
    } else {
      segments.push({ type: "line", ...center });
    }
  }
  segments.push({ type: "close" });
  return segments;
}

export function drawNativeChartSceneToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  scene: DecoratedChartScene,
  x: number,
  y: number,
): void {
  const style = scene.style;
  const xx = (v: number): number => pxToPt(x + v);
  const yy = (v: number): number => pxToPt(y + v);
  writer.saveGraphicsState(pageIndex);
  try {
    writer.clipRect(
      pageIndex,
      xx(0),
      yy(0),
      pxToPt(scene.bounds.width),
      pxToPt(scene.bounds.height),
    );
    writer.drawRect(pageIndex, {
      x: xx(0),
      y: yy(0),
      width: pxToPt(scene.bounds.width),
      height: pxToPt(scene.bounds.height),
      fill: style?.paperColor ?? "#ffffff",
    });
    const drawRules = (kind: "grid" | "axis", color: string): void => {
      for (const rule of scene.rules) {
        if (rule.kind !== kind) continue;
        writer.drawLine(pageIndex, {
          x1: xx(rule.from.x),
          y1: yy(rule.from.y),
          x2: xx(rule.to.x),
          y2: yy(rule.to.y),
          stroke: color,
          lineWidth: pxToPt(1),
        });
      }
    };
    drawRules("grid", style?.gridColor ?? "#e2e8f0");
    writer.saveGraphicsState(pageIndex);
    try {
      const plot = scene.plot;
      writer.clipRect(
        pageIndex,
        xx(plot.x),
        yy(plot.y),
        pxToPt(plot.width),
        pxToPt(plot.height),
      );
      for (const p of scene.primitives) {
        const paint = chartPreviewPrimitivePaint(p, style);
        const explicitStroke =
          p.strokeColor !== undefined ||
          p.strokeShade !== undefined ||
          p.strokeWidth !== undefined;
        const stroke =
          explicitStroke && paint.stroke
            ? { stroke: paint.stroke, lineWidth: pxToPt(paint.strokeWidth) }
            : {};
        if (p.kind === "rect") {
          writer.drawRect(pageIndex, {
            x: xx(p.box.x),
            y: yy(p.box.y),
            width: pxToPt(p.box.width),
            height: pxToPt(p.box.height),
            ...(paint.fill ? { fill: paint.fill } : {}),
            ...stroke,
          });
        } else if (p.kind === "line") {
          if (!paint.stroke) continue;
          writer.drawLine(pageIndex, {
            x1: xx(p.from.x),
            y1: yy(p.from.y),
            x2: xx(p.to.x),
            y2: yy(p.to.y),
            stroke: paint.stroke,
            lineWidth: pxToPt(paint.strokeWidth),
          });
        } else if (p.kind === "polygon") {
          if (p.points.length < 3) continue;
          const segments: OasisPdfPathSegment[] = p.points.map(
            (point, index) => ({
              type: index === 0 ? "move" : "line",
              x: xx(point.x),
              y: yy(point.y),
            }),
          );
          segments.push({ type: "close" });
          writer.drawPath(pageIndex, {
            segments,
            ...(paint.fill ? { fill: paint.fill } : {}),
            ...stroke,
          });
        } else {
          const segments = chartRadialPath(p).map((s): OasisPdfPathSegment => {
            if (s.type === "close") return s;
            if (s.type === "cubic") {
              return {
                type: "cubic",
                x: xx(s.x),
                y: yy(s.y),
                x1: xx(s.x1),
                y1: yy(s.y1),
                x2: xx(s.x2),
                y2: yy(s.y2),
              };
            }
            return { type: s.type, x: xx(s.x), y: yy(s.y) };
          });
          writer.drawPath(pageIndex, {
            segments,
            ...(paint.fill ? { fill: paint.fill } : {}),
            ...stroke,
          });
        }
      }
    } finally {
      writer.restoreGraphicsState(pageIndex);
    }
    drawRules("axis", style?.axisColor ?? "#64748b");
    for (const key of scene.legendKeys) {
      const paint = chartPreviewLegendKeyPaint(key, style);
      writer.drawRect(pageIndex, {
        x: xx(key.box.x),
        y: yy(key.box.y),
        width: pxToPt(key.box.width),
        height: pxToPt(key.box.height),
        ...(paint.fill ? { fill: paint.fill } : {}),
        ...(paint.stroke
          ? { stroke: paint.stroke, lineWidth: pxToPt(paint.strokeWidth) }
          : {}),
      });
    }
    for (const text of scene.textRuns) {
      const bold = text.role === "title" || text.role === "dataLabel";
      const family = style?.fontFor(text.role) ?? "Arial";
      const face = fonts.resolveFontFace({
        fontFamily: family,
        bold,
        italic: false,
      });
      writer.drawText(pageIndex, {
        x: xx(text.box.x),
        y: yy(text.baseline),
        text: text.text,
        fontSize: pxToPt(chartPreviewFontSize(text.role)),
        fontResourceName: face.writerResourceName,
        color: text.inside ? "#ffffff" : (style?.textColor ?? "#1e293b"),
        bold,
      });
    }
  } finally {
    writer.restoreGraphicsState(pageIndex);
  }
}

export function drawAuthoredNativeChartToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  chart: EditorNativeChartData,
  rect: { x: number; y: number; width: number; height: number },
  theme?: EditorThemeData | undefined,
): boolean {
  try {
    const style = resolveChartStyle(theme, chart.model);
    const result = layoutDecoratedChart(chart.model, rect.width, rect.height, {
      measure: (text, role) => measureChartPreviewText(text, role, style),
      style,
    });
    if (result.kind !== "scene") return false;
    drawNativeChartSceneToPdf(
      writer,
      fonts,
      pageIndex,
      result.scene,
      rect.x,
      rect.y,
    );
    return true;
  } catch {
    return false;
  }
}

export function tryDrawNativeChartToPdf(
  writer: OasisPdfWriter,
  fonts: PdfFontRegistry,
  pageIndex: number,
  document: EditorDocument,
  run: EditorOpaqueRunData,
  rect: { x: number; y: number; width: number; height: number },
  paragraphId?: string,
): boolean {
  const model = paragraphId
    ? resolveNativeChartPreviewModel(document, paragraphId, run)
    : undefined;
  if (!model) return false;
  const theme = document.design?.themeData;
  const style = resolveChartStyle(theme, model);
  const result = layoutDecoratedChart(model, rect.width, rect.height, {
    measure: (text, role) => measureChartPreviewText(text, role, style),
    style,
  });
  if (result.kind !== "scene") return false;
  drawNativeChartSceneToPdf(
    writer,
    fonts,
    pageIndex,
    result.scene,
    rect.x,
    rect.y,
  );
  return true;
}
