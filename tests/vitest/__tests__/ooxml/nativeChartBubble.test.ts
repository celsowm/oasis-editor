import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const lit = (tag: string, values: (number | null)[]): string =>
  `<c:${tag}><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`))
    .join("")}</c:numLit></c:${tag}>`;
const bubbleXml = (sizes: (number | null)[], withSizes = true): string =>
  `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea><c:bubbleChart><c:ser><c:idx val="0"/><c:order val="0"/>${lit("xVal", [1, 2, 3])}${lit("yVal", [4, 8, 6])}${withSizes ? lit("bubbleSize", sizes) : ""}</c:ser><c:axId val="1"/><c:axId val="2"/></c:bubbleChart><c:valAx><c:axId val="1"/></c:valAx><c:valAx><c:axId val="2"/></c:valAx></c:plotArea></c:chart></c:chartSpace>`;

function markers(sizes: (number | null)[]) {
  const parsed = parseNativeChart(bubbleXml(sizes));
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 400, 300);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return {
    model: parsed.chart,
    markers: layout.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> => p.kind === "marker",
    ),
    lines: layout.scene.primitives.filter((p) => p.kind === "line"),
  };
}

describe("OX-021 W bubble projection", () => {
  it("reads xVal, yVal and bubbleSize", () => {
    const { model } = markers([1, 4, 9]);
    expect(model.kind).toBe("bubbleChart");
    expect(model.series[0]!.bubbleSizes?.points.map((p) => p.value)).toEqual([
      1, 4, 9,
    ]);
  });

  it("scales bubble area with the size value and draws no connecting line", () => {
    const { markers: ms, lines } = markers([1, 4, 16]);
    expect(lines).toHaveLength(0);
    expect(ms).toHaveLength(3);
    // Area proportional to size: radius ratio is the square root of 4 = 2.
    expect(ms[1]!.radius / ms[0]!.radius).toBeCloseTo(2, 5);
    expect(ms[2]!.radius / ms[1]!.radius).toBeCloseTo(2, 5);
  });

  it("skips points with a missing or non-positive size", () => {
    const { markers: ms } = markers([4, null, 0]);
    expect(ms.map((m) => m.point)).toEqual([0]);
  });

  it("is unsupported without any bubble size", () => {
    const parsed = parseNativeChart(bubbleXml([], false));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(layoutNativeChart(parsed.chart, 400, 300).kind).toBe("unsupported");
  });
});
