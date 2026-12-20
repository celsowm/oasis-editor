import { describe, expect, it } from "vitest";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";

const model: NativeChartModel = {
  kind: "barChart",
  title: "Revenue",
  legendPosition: "b",
  axisIds: [],
  series: [{
    index: 5, order: 0, name: "Series",
    categories: { count: 3, points: [{ index: 0, value: "First" }, { index: 1, value: "A very long category label" }, { index: 2, value: "Third" }] },
    values: { count: 3, points: [{ index: 0, value: 10 }, { index: 1, value: -5 }, { index: 2, value: 20 }] },
  }],
};

const options = {
  measure: (text: string) => ({ width: Array.from(text).length * 7, ascent: 9, descent: 3 }),
};

function scene(chart = model, width = 400, height = 300) {
  const result = layoutDecoratedChart(chart, width, height, options);
  if (result.kind !== "scene") throw Error(result.reason);
  return result.scene;
}

describe("native chart decorations (OX-021 C2)", () => {
  it("reserves measured text cells and positions title, legend and axes", () => {
    const s = scene();
    expect(s.textRuns.map(run => run.role)).toContain("title");
    expect(s.textRuns.filter(run => run.role === "tick")).toHaveLength(5);
    expect(s.legendKeys[0]?.series).toBe(5);
    expect(s.rules.filter(rule => rule.kind === "axis")).toHaveLength(2);
    for (const t of s.textRuns) {
      expect(t.box.x).toBeGreaterThanOrEqual(0);
      expect(t.box.y).toBeGreaterThanOrEqual(0);
      expect(t.box.x + t.box.width).toBeLessThanOrEqual(s.bounds.width);
      expect(t.box.y + t.box.height).toBeLessThanOrEqual(s.bounds.height);
      expect(t.baseline).toBe(t.box.y + 9);
    }
    expect(s.legendKeys[0]!.box.y).toBeGreaterThan(s.plot.y + s.plot.height);
  });

  it("ellipsizes labels without losing their original text", () => {
    const s = scene(model, 260, 250);
    const label = s.textRuns.find(run => run.fullText === "A very long category label");
    expect(label?.text.endsWith("…")).toBe(true);
    expect(label!.box.width).toBeLessThan(s.plot.width / 3);
  });

  it("does not overlap left legend with the vertical axis labels", () => {
    const s = scene({ ...model, legendPosition: "l" });
    const legend = s.textRuns.find(run => run.role === "legend")!;
    const ticks = s.textRuns.filter(run => run.role === "tick");
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) expect(tick.box.x).toBeGreaterThanOrEqual(legend.box.x + legend.box.width);
  });

  it("positions horizontal bars with measured category labels", () => {
    const s = scene({ ...model, direction: "bar" });
    expect(s.orientation).toBe("horizontal");
    for (const label of s.textRuns.filter(run => run.role === "category")) {
      expect(label.box.x + label.box.width).toBeLessThan(s.plot.x);
    }
  });

  it("leaves radial plots circular and without axis rules", () => {
    const positive = { ...model, kind: "doughnutChart" as const, series: model.series.map(s => ({ ...s, values: { ...s.values, points: s.values.points.map(p => ({ ...p, value: Math.abs(p.value!) })) } })) };
    const s = scene(positive);
    expect(s.rules).toEqual([]);
    expect(s.primitives.filter(p => p.kind === "sector")).toHaveLength(3);
    expect(s.legendKeys.map(k => k.point)).toEqual([0, 1, 2]);
  });

  it("uses supplied numeric format and rejects invalid measurement callbacks", () => {
    const result = layoutDecoratedChart(model, 400, 300, { ...options, formatTick: n => "v" + n });
    expect(result.kind).toBe("scene");
    if (result.kind === "scene") expect(result.scene.textRuns.filter(t => t.role === "tick").every(t => t.fullText.startsWith("v"))).toBe(true);
    expect(layoutDecoratedChart(model, 400, 300, { measure: () => ({ width: NaN, ascent: 9, descent: 3 }) }).kind).toBe("unsupported");
  });

  it("fails closed when a long legend cannot fit", () => {
    const many = { ...model, legendPosition: "r", series: Array.from({ length: 30 }, (_, index) => ({ ...model.series[0]!, index, order: index })) };
    expect(layoutDecoratedChart(many, 240, 120, options)).toEqual({ kind: "unsupported", reason: "legend-does-not-fit" });
  });

  it("formats ticks and places measured data labels", () => {
    const formatted = { ...model, numberFormat: "#,##0.00" };
    const fs = scene(formatted);
    expect(fs.textRuns.filter((run) => run.role === "tick")[0]?.fullText).toBe("-5.00");
    expect(fs.textRuns.filter((run) => run.role === "tick").at(-1)?.fullText).toBe("20.00");
    const withLabels = {
      ...model,
      numberFormat: "0.0",
      dataLabels: { showValue: true, position: "t" as const, formatCode: "0.0%" },
    };
    const ls = scene(withLabels);
    const labels = ls.textRuns.filter((run) => run.role === "dataLabel");
    expect(labels.map((run) => run.fullText)).toEqual(["1000.0%", "-500.0%", "2000.0%"]);
    expect(labels.every((run) => run.series === 5 && run.box.width > 0)).toBe(true);
  });

  it("formats percent-stacked axes without rescaling raw data labels", () => {
    const percent: NativeChartModel = {
      kind: "barChart",
      grouping: "percentStacked",
      legendPosition: "b",
      axisIds: [],
      dataLabels: { showValue: true, position: "t" },
      series: [
        { index: 0, order: 0, name: "A", values: { count: 2, points: [{ index: 0, value: 1 }, { index: 1, value: 2 }] } },
        { index: 1, order: 1, name: "B", values: { count: 2, points: [{ index: 0, value: 1 }, { index: 1, value: 2 }] } },
      ],
    };
    const s = scene(percent);
    const ticks = s.textRuns.filter((run) => run.role === "tick");
    expect(ticks[0]?.fullText).toBe("0%");
    expect(ticks.at(-1)?.fullText).toBe("100%");
    expect(s.textRuns.filter((run) => run.role === "dataLabel").map((run) => run.fullText)).toEqual(["1", "2", "1", "2"]);
  });

  it("draws independent scatter x-axis ticks instead of category labels", () => {
    const scatter: NativeChartModel = {
      kind: "scatterChart",
      title: "Pairs",
      legendPosition: "r",
      axisIds: [],
      numberFormat: "0.0",
      series: [{
        index: 0, order: 0, name: "S",
        xValues: { count: 2, points: [{ index: 0, value: 1 }, { index: 1, value: 3 }] },
        values: { count: 2, points: [{ index: 0, value: 2 }, { index: 1, value: 4 }] },
      }],
    };
    const s = scene(scatter);
    expect(s.textRuns.some((run) => run.role === "category")).toBe(false);
    expect(s.textRuns.filter((run) => run.role === "tick").length).toBe(10);
  });
});
