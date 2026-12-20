import { describe, expect, it, vi } from "vitest";
import { paintNativeChartScene } from "@/ui/canvas/canvasNativeChartPainter.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { chartPreviewColor } from "@/ooxml/word/nativeChartPreviewStyle.js";

function context() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    setLineDash: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
  };
}

function scene(kind: NativeChartModel["kind"]) {
  const result = layoutDecoratedChart(
    {
      kind,
      title: "Sales",
      legendPosition: "b",
      axisIds: [],
      series: [{
        index: 0, order: 0, name: "Revenue",
        values: { count: 2, points: [{ index: 0, value: 1 }, { index: 1, value: 3 }] },
      }],
    },
    400, 300,
    { measure: (text) => ({ width: text.length * 6, ascent: 9, descent: 3 }) },
  );
  if (result.kind !== "scene") throw Error(result.reason);
  return result.scene;
}

describe("native chart canvas painter (OX-021 D1)", () => {
  it("paints the shared column geometry and text baselines at the requested origin", () => {
    const ctx = context();
    const s = scene("barChart");
    paintNativeChartScene(ctx as unknown as CanvasRenderingContext2D, s, 20, 30);
    expect(ctx.translate).toHaveBeenCalledWith(20, 30);
    for (const p of s.primitives) {
      if (p.kind === "rect") {
        expect(ctx.fillRect).toHaveBeenCalledWith(p.box.x, p.box.y, p.box.width, p.box.height);
      }
    }
    for (const t of s.textRuns) expect(ctx.fillText).toHaveBeenCalledWith(t.text, t.box.x, t.baseline);
    expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
  });

  it("uses reverse inner arcs for doughnut sectors", () => {
    const ctx = context();
    const s = scene("doughnutChart");
    paintNativeChartScene(ctx as unknown as CanvasRenderingContext2D, s, 0, 0);
    for (const p of s.primitives) {
      if (p.kind === "sector") expect(ctx.arc).toHaveBeenCalledWith(p.center.x, p.center.y, p.innerRadius, p.endAngle, p.startAngle, true);
    }
    expect(ctx.fill).toHaveBeenCalledTimes(2);
  });

  it("restores both canvas states when drawing throws", () => {
    const ctx = context();
    ctx.fillRect.mockImplementationOnce(() => {}).mockImplementationOnce(() => { throw Error("paint failed"); });
    expect(() => paintNativeChartScene(ctx as unknown as CanvasRenderingContext2D, scene("barChart"), 0, 0)).toThrow("paint failed");
    expect(ctx.save.mock.calls.length).toBe(ctx.restore.mock.calls.length);
  });

  it("uses stable palette keys for series and radial points", () => {
    expect(chartPreviewColor(0)).toBe(chartPreviewColor(7));
    expect(chartPreviewColor(5, 1)).toBe(chartPreviewColor(1));
  });

  it("fills area polygons and paints data labels through the shared scene", () => {
    const ctx = context();
    const result = layoutDecoratedChart(
      {
        kind: "areaChart",
        legendPosition: "b",
        axisIds: [],
        dataLabels: { showValue: true, position: "t" },
        series: [{
          index: 2,
          order: 0,
          name: "Area",
          values: { count: 2, points: [{ index: 0, value: 2 }, { index: 1, value: 4 }] },
        }],
      },
      400,
      300,
      { measure: (text) => ({ width: text.length * 6, ascent: 9, descent: 3 }) },
    );
    if (result.kind !== "scene") throw Error(result.reason);
    paintNativeChartScene(ctx as unknown as CanvasRenderingContext2D, result.scene, 0, 0);
    expect(ctx.closePath).toHaveBeenCalled();
    const labels = result.scene.textRuns.filter((run) => run.role === "dataLabel");
    expect(labels.map((run) => run.fullText)).toEqual(["2", "4"]);
    for (const label of labels) expect(ctx.fillText).toHaveBeenCalledWith(label.text, label.box.x, label.baseline);
  });
});
