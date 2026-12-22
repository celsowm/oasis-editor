import { describe, expect, it } from "vitest";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import {
  collectChartElements,
  hitTestChartElement,
  nextChartSelection,
} from "@/ooxml/word/nativeChartElements.js";

const options = {
  measure: (text: string) => ({ width: Array.from(text).length * 7, ascent: 9, descent: 3 }),
};

function cache<T>(values: T[]) {
  return { count: values.length, points: values.map((value, index) => ({ index, value })) };
}

function scene(model: NativeChartModel, w = 400, h = 300) {
  const r = layoutDecoratedChart(model, w, h, options);
  if (r.kind !== "scene") throw Error(r.reason);
  return r.scene;
}

const bar: NativeChartModel = {
  kind: "barChart",
  title: "Revenue",
  legendPosition: "b",
  axisIds: [],
  series: [
    { index: 0, order: 0, name: "A", categories: cache(["x", "y"]), values: cache([10, 20]) },
    { index: 1, order: 1, name: "B", categories: cache(["x", "y"]), values: cache([5, 8]) },
  ],
};

describe("OX-021 T chart element selection", () => {
  it("identifies individual bars with stable ids", () => {
    const s = scene(bar);
    const els = collectChartElements(s);
    const bars = els.filter((e) => e.role === "dataPoint");
    expect(bars).toHaveLength(4);
    expect(els.map((e) => e.id)).toContain("dataPoint:1:0");
    const target = bars.find((e) => e.id === "dataPoint:0:1")!;
    const center = {
      x: target.bounds.x + target.bounds.width / 2,
      y: target.bounds.y + target.bounds.height / 2,
    };
    const hit = hitTestChartElement(els, center);
    expect(hit?.id).toBe("dataPoint:0:1");
    // Ids are deterministic across layouts.
    expect(collectChartElements(scene(bar)).map((e) => e.id)).toEqual(
      els.map((e) => e.id),
    );
  });

  it("hits title and legend, then plot area and chart area by z-order", () => {
    const s = scene(bar);
    const els = collectChartElements(s);
    const title = els.find((e) => e.role === "title")!;
    expect(
      hitTestChartElement(els, {
        x: title.bounds.x + 1,
        y: title.bounds.y + 1,
      })?.role,
    ).toBe("title");
    const legend = els.find((e) => e.role === "legendEntry")!;
    expect(
      hitTestChartElement(els, {
        x: legend.bounds.x + 1,
        y: legend.bounds.y + 1,
      })?.role,
    ).toBe("legendEntry");
    expect(
      hitTestChartElement(els, { x: s.plot.x + 0.5, y: s.plot.y + 0.5 })?.role,
    ).toMatch(/plotArea|gridline|valueAxis/);
    expect(hitTestChartElement(els, { x: 1, y: s.bounds.height - 1 })?.role).toBe(
      "chartArea",
    );
    expect(hitTestChartElement(els, { x: -50, y: -50 })).toBeNull();
  });

  it("hits pie wedges by angle and respects the doughnut hole", () => {
    const pie: NativeChartModel = {
      kind: "doughnutChart",
      holeSize: 50,
      axisIds: [],
      series: [{ index: 0, order: 0, name: "S", categories: cache(["a", "b"]), values: cache([75, 25]) }],
    };
    const s = scene(pie);
    const els = collectChartElements(s);
    const wedges = els.filter((e) => e.role === "dataPoint");
    expect(wedges).toHaveLength(2);
    const w0 = wedges[0]!;
    const cx = w0.bounds.x + w0.bounds.width / 2;
    const cy = w0.bounds.y + w0.bounds.height / 2;
    // Hole centre is not a wedge.
    expect(hitTestChartElement(els, { x: cx, y: cy })?.role).not.toBe("dataPoint");
    // Mid-radius to the right of centre is the start of the first wedge.
    const r = w0.bounds.width / 2;
    expect(hitTestChartElement(els, { x: cx + r * 0.8, y: cy + 1 })?.id).toBe(
      "dataPoint:0:0",
    );
  });

  it("walks selection: text -> object -> element -> object -> text", () => {
    const els = collectChartElements(scene(bar));
    const bar0 = els.find((e) => e.role === "dataPoint")!;
    let st = nextChartSelection({ level: "text" }, { type: "click", element: bar0 });
    expect(st).toEqual({ level: "object" });
    st = nextChartSelection(st, { type: "click", element: bar0 });
    expect(st).toEqual({ level: "element", elementId: bar0.id });
    st = nextChartSelection(st, { type: "escape" });
    expect(st).toEqual({ level: "object" });
    expect(nextChartSelection(st, { type: "escape" })).toEqual({ level: "text" });
    expect(
      nextChartSelection(
        { level: "element", elementId: "x" },
        { type: "click", element: els.find((e) => e.role === "chartArea")! },
      ),
    ).toEqual({ level: "object" });
  });
});
