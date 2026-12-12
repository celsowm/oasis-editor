import { describe, expect, it, vi } from "vitest";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { chartRadialPath, drawNativeChartSceneToPdf } from "@/export/pdf/draw/drawNativeChart.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";

function scene(kind: NativeChartModel["kind"]) {
  const result = layoutDecoratedChart({
    kind, title: "Sales", legendPosition: "b", axisIds: [],
    series: [{ index: 0, order: 0, name: "Revenue", values: { points: [{ index: 0, value: 1 }, { index: 1, value: 3 }] } }],
  }, 400, 300, { measure: text => ({ width: text.length * 6, ascent: 9, descent: 3 }) });
  if (result.kind !== "scene") throw Error(result.reason);
  return result.scene;
}

describe("native chart PDF painter (OX-021 D2)", () => {
  it("uses vector rectangles and searchable text operators at the same scene baselines", () => {
    const writer = new OasisPdfWriter();
    const page = writer.addPage({ width: 600, height: 800 });
    const text = vi.spyOn(writer, "drawText");
    const rect = vi.spyOn(writer, "drawRect");
    const image = vi.spyOn(writer, "drawImage");
    const s = scene("barChart");
    drawNativeChartSceneToPdf(writer, new PdfFontRegistry(), page, s, 20, 30);
    for (const t of s.textRuns) {
      expect(text).toHaveBeenCalledWith(page, expect.objectContaining({ text: t.text, x: (20 + t.box.x) * 0.75, y: (30 + t.baseline) * 0.75 }));
    }
    expect(rect.mock.calls.length).toBeGreaterThan(2);
    expect(image).not.toHaveBeenCalled();
    expect(new Uint8Array(writer.toArrayBuffer()).length).toBeGreaterThan(0);
  });

  it("constructs an annulus with opposite-winding inner cubic arcs", () => {
    const path = chartRadialPath({ kind: "sector", center: { x: 0, y: 0 }, radius: 10, innerRadius: 5, startAngle: 0, endAngle: Math.PI * 2, series: 0, point: 0 });
    const cubics = path.filter(s => s.type === "cubic");
    expect(cubics).toHaveLength(8);
    expect(cubics[0]!.y1).toBeGreaterThan(0);
    expect(cubics[4]!.y1).toBeLessThan(0);
    expect(path.at(-1)).toEqual({ type: "close" });
  });

  it("paints radial paths without image resources", () => {
    const writer = new OasisPdfWriter();
    const page = writer.addPage({ width: 600, height: 800 });
    const paths = vi.spyOn(writer, "drawPath");
    const image = vi.spyOn(writer, "drawImage");
    drawNativeChartSceneToPdf(writer, new PdfFontRegistry(), page, scene("doughnutChart"), 0, 0);
    expect(paths).toHaveBeenCalledTimes(2);
    expect(image).not.toHaveBeenCalled();
  });

  it("balances the graphics state if a vector primitive throws", () => {
    const writer = new OasisPdfWriter();
    const page = writer.addPage({ width: 600, height: 800 });
    const save = vi.spyOn(writer, "saveGraphicsState");
    const restore = vi.spyOn(writer, "restoreGraphicsState");
    vi.spyOn(writer, "drawPath").mockImplementationOnce(() => { throw Error("paint"); });
    expect(() => drawNativeChartSceneToPdf(writer, new PdfFontRegistry(), page, scene("pieChart"), 0, 0)).toThrow("paint");
    expect(save.mock.calls.length).toBe(restore.mock.calls.length);
  });
});
