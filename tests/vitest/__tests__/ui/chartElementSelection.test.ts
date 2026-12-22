import { describe, expect, it } from "vitest";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import {
  chartElementsFor,
  resolveChartElementAt,
  stepChartElement,
} from "@/ui/app/chartElementSelection.js";

function cache<T>(values: T[]) {
  return { count: values.length, points: values.map((value, index) => ({ index, value })) };
}

const model: NativeChartModel = {
  kind: "barChart",
  title: "Revenue",
  legendPosition: "r",
  axisIds: [],
  series: [
    { index: 0, order: 0, name: "A", categories: cache(["x", "y"]), values: cache([10, 20]) },
  ],
};

describe("OX-021 T chart element selection wiring helper", () => {
  it("resolves bars and ignores the bare chart area", () => {
    const els = chartElementsFor(model, 480, 288);
    expect(els.length).toBeGreaterThan(3);
    const bar = els.find((e) => e.id === "dataPoint:0:1")!;
    const hit = resolveChartElementAt(
      els,
      bar.bounds.x + bar.bounds.width / 2,
      bar.bounds.y + bar.bounds.height / 2,
    );
    expect(hit?.id).toBe("dataPoint:0:1");
    expect(resolveChartElementAt(els, 1, 287)).toBeNull();
    expect(resolveChartElementAt(els, -10, -10)).toBeNull();
  });

  it("yields no elements for a chart that cannot be laid out", () => {
    expect(chartElementsFor(model, 10, 10)).toEqual([]);
  });
});

describe("OX-021 T keyboard element walk", () => {
  const els = chartElementsFor(model, 480, 288);
  const walkable = els.filter((e) => e.role !== "chartArea");

  it("enters at the first element forward and the last backward", () => {
    expect(stepChartElement(els, null, 1)?.id).toBe(walkable[0]!.id);
    expect(stepChartElement(els, null, -1)?.id).toBe(walkable.at(-1)!.id);
  });

  it("steps and wraps, never landing on the chart area", () => {
    let id: string | null = null;
    const seen: string[] = [];
    for (let i = 0; i < walkable.length + 1; i += 1) {
      id = stepChartElement(els, id, 1)!.id;
      seen.push(id);
    }
    expect(seen.slice(0, walkable.length)).toEqual(walkable.map((e) => e.id));
    expect(seen.at(-1)).toBe(walkable[0]!.id);
    expect(seen.some((s) => s.startsWith("chartArea"))).toBe(false);
    expect(stepChartElement(els, walkable[0]!.id, -1)?.id).toBe(
      walkable.at(-1)!.id,
    );
  });

  it("returns null when nothing is selectable", () => {
    expect(stepChartElement([], null, 1)).toBeNull();
  });
});
