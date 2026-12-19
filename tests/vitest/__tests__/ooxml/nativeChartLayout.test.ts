import { describe, expect, it } from "vitest";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";

function chart(
  kind: NativeChartModel["kind"] = "barChart",
  data: Array<number | null> = [10, null, -5],
): NativeChartModel {
  return {
    kind,
    title: "Example",
    legendPosition: "b",
    axisIds: [],
    series: [
      {
        index: 7,
        order: 0,
        name: "Revenue",
        categories: {
          count: data.length,
          points: [
            { index: 0, value: "A" },
            { index: 2, value: "C" },
          ],
        },
        values: {
          count: data.length,
          points: data.map((value, index) => ({ index, value })),
        },
      },
    ],
  };
}

function scene(model: NativeChartModel) {
  const result = layoutNativeChart(model, 400, 300);
  if (result.kind !== "scene") throw new Error(result.reason);
  return result.scene;
}

describe("native chart layout (OX-021 C1)", () => {
  it("preserves sparse category positions and signed column geometry", () => {
    const s = scene(chart());
    const bars = s.primitives.filter((p) => p.kind === "rect");
    expect(bars.map((p) => p.point)).toEqual([0, 2]);
    expect(bars[0]!.box.y + bars[0]!.box.height).toBeCloseTo(bars[1]!.box.y);
    expect(bars[1]!.box.x - bars[0]!.box.x).toBeCloseTo((s.plot.width * 2) / 3);
    expect(s.categories.map((p) => p.text)).toEqual(["A", "2", "C"]);
    expect(s.legend).toEqual([{ series: 7, text: "Revenue" }]);
  });

  it("lays out horizontal bars and separates clustered series", () => {
    const model = chart();
    model.direction = "bar";
    model.grouping = "clustered";
    model.series.push({ ...model.series[0]!, index: 8, order: 1 });
    const s = scene(model);
    const bars = s.primitives.filter((p) => p.kind === "rect");
    expect(s.orientation).toBe("horizontal");
    expect(bars[0]!.box.y + bars[0]!.box.height).toBeCloseTo(bars[2]!.box.y);
    expect(bars[1]!.box.x + bars[1]!.box.width).toBeCloseTo(bars[0]!.box.x);
  });

  it("splits line segments at gaps instead of joining points", () => {
    const s = scene(chart("lineChart", [1, 2, null, 4, 5]));
    expect(s.primitives.filter((p) => p.kind === "line")).toHaveLength(2);
    expect(s.primitives.filter((p) => p.kind === "marker").map((p) => p.point)).toEqual([0, 1, 3, 4]);
  });

  it("creates complete radial sweeps and distinct doughnut holes", () => {
    for (const kind of ["pieChart", "doughnutChart"] as const) {
      const s = scene(chart(kind, [1, 0, 3]));
      const sectors = s.primitives.filter((p) => p.kind === "sector");
      expect(sectors.map((p) => p.point)).toEqual([0, 2]);
      expect(sectors[0]!.endAngle - sectors[0]!.startAngle).toBeCloseTo(Math.PI / 2);
      expect(sectors[1]!.endAngle - sectors[0]!.startAngle).toBeCloseTo(Math.PI * 2);
      expect(sectors[0]!.innerRadius).toBe(kind === "pieChart" ? 0 : sectors[0]!.radius / 2);
    }
  });

  it("does not overflow scales with extreme finite numbers", () => {
    const s = scene(chart("barChart", [Number.MAX_VALUE, 0, -Number.MAX_VALUE]));
    for (const p of s.primitives) {
      if (p.kind === "rect") expect(Object.values(p.box).every(Number.isFinite)).toBe(true);
    }
    expect(s.ticks.every((tick) => Number.isFinite(tick.value) && Number.isFinite(tick.position))).toBe(true);
  });

  it("keeps all-zero series finite and deterministic", () => {
    const model = chart("barChart", [0, 0, 0]);
    const s = scene(model);
    expect(s.primitives.filter((p) => p.kind === "rect").every((p) => p.box.height === 0)).toBe(true);
    expect(scene(model)).toEqual(s);
  });

  it("rejects unsupported families, grouping, bounds and negative radial data", () => {
    const stacked = chart();
    stacked.grouping = "stacked";
    for (const model of [stacked, chart("scatterChart"), chart("areaChart"), chart("pieChart"), chart("pieChart", [0, 0, 0])]) {
      expect(layoutNativeChart(model, 400, 300).kind).toBe("unsupported");
    }
    expect(layoutNativeChart(chart(), NaN, 300).kind).toBe("unsupported");
    expect(layoutNativeChart(chart(), 10, 300).kind).toBe("unsupported");
  });

  it("bounds dense output before building geometry", () => {
    const model = chart();
    model.series[0]!.values.count = 10000;
    expect(layoutNativeChart(model, 400, 300)).toEqual({
      kind: "unsupported",
      reason: "layout-point-limit",
    });
  });
});
