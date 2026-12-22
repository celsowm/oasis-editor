import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const ser = (idx: number, values: number[]): string =>
  `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/><c:cat><c:strLit><c:ptCount val="${values.length}"/>${values
    .map((_, i) => `<c:pt idx="${i}"><c:v>c${i}</c:v></c:pt>`)
    .join("")}</c:strLit></c:cat><c:val><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("")}</c:numLit></c:val></c:ser>`;

function combo(options: {
  barGrouping?: string;
  lineAxes?: string;
  barDir?: string;
}): string {
  return (
    `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea>` +
    `<c:barChart><c:barDir val="${options.barDir ?? "col"}"/><c:grouping val="${options.barGrouping ?? "clustered"}"/>${ser(0, [4, 8, 6])}${ser(1, [2, 3, 5])}<c:axId val="1"/><c:axId val="2"/></c:barChart>` +
    `<c:lineChart><c:grouping val="standard"/>${ser(2, [5, 7, 9])}${options.lineAxes ?? '<c:axId val="1"/><c:axId val="2"/>'}</c:lineChart>` +
    '<c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx></c:plotArea></c:chart></c:chartSpace>'
  );
}

describe("OX-021 W column + line combo", () => {
  it("projects columns and a line over the shared axis", () => {
    const parsed = parseNativeChart(combo({}));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.kind).toBe("barChart");
    expect(parsed.chart.series.map((s) => s.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const prims = layout.scene.primitives;
    // 2 column series x 3 categories, the line series draws no rect.
    expect(prims.filter((p) => p.kind === "rect")).toHaveLength(6);
    expect(
      prims.filter((p) => p.kind === "rect" && p.series === 2),
    ).toHaveLength(0);
    expect(
      prims.filter((p) => p.kind === "line" && p.series === 2),
    ).toHaveLength(2);
    expect(
      prims.filter((p) => p.kind === "marker" && p.series === 2),
    ).toHaveLength(3);
  });

  it("splits each slot between the column series only", () => {
    const parsed = parseNativeChart(combo({}));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const rects = layout.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    const first = rects.find((r) => r.series === 0 && r.point === 0)!;
    const second = rects.find((r) => r.series === 1 && r.point === 0)!;
    // Adjacent columns of equal width: no gap reserved for the line series.
    expect(second.box.x - first.box.x).toBeCloseTo(first.box.width, 5);
  });

  it("stays opaque when the line uses other axes or columns are stacked/horizontal", () => {
    for (const options of [
      { lineAxes: '<c:axId val="3"/><c:axId val="4"/>' },
      { barGrouping: "stacked" },
      { barDir: "bar" },
    ]) {
      const parsed = parseNativeChart(combo(options));
      expect(parsed.kind).toBe("opaque");
    }
  });
});
