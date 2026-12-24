import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const ser = (idx: number, values: number[]): string =>
  `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/><c:cat><c:strLit><c:ptCount val="${values.length}"/>${values
    .map((_, i) => `<c:pt idx="${i}"><c:v>c${i}</c:v></c:pt>`)
    .join(
      "",
    )}</c:strLit></c:cat><c:val><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("")}</c:numLit></c:val></c:ser>`;

function combo(options: {
  barGrouping?: string;
  lineAxes?: string;
  barDir?: string;
  secondary?: string;
}): string {
  return (
    `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea>` +
    `<c:barChart><c:barDir val="${options.barDir ?? "col"}"/><c:grouping val="${options.barGrouping ?? "clustered"}"/>${ser(0, [4, 8, 6])}${ser(1, [2, 3, 5])}<c:axId val="1"/><c:axId val="2"/></c:barChart>` +
    `<c:lineChart><c:grouping val="standard"/>${ser(2, [5, 7, 9])}${options.lineAxes ?? '<c:axId val="1"/><c:axId val="2"/>'}</c:lineChart>` +
    '<c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>' +
    (options.secondary ?? "") +
    "</c:plotArea></c:chart></c:chartSpace>"
  );
}

function areaCombo(
  options: {
    areaGrouping?: string;
    lineAxes?: string;
    secondary?: string;
  } = {},
): string {
  return (
    `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea>` +
    `<c:areaChart><c:grouping val="${options.areaGrouping ?? "standard"}"/>${ser(0, [4, 8, 6])}${ser(1, [2, 3, 5])}<c:axId val="1"/><c:axId val="2"/></c:areaChart>` +
    `<c:lineChart><c:grouping val="standard"/>${ser(2, [5, 7, 9])}${options.lineAxes ?? '<c:axId val="1"/><c:axId val="2"/>'}</c:lineChart>` +
    '<c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>' +
    (options.secondary ?? "") +
    "</c:plotArea></c:chart></c:chartSpace>"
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

  it("stays opaque when the line axes collide or the bar grouping is unsupported", () => {
    for (const options of [
      { lineAxes: '<c:axId val="3"/><c:axId val="2"/>' },
      { barGrouping: "standard" },
    ]) {
      const parsed = parseNativeChart(combo(options));
      expect(parsed.kind).toBe("opaque");
    }
  });

  it("stacks columns under an unstacked line overlay", () => {
    const parsed = parseNativeChart(combo({ barGrouping: "stacked" }));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.grouping).toBe("stacked");
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    const rects = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    // Both column series of each category share the full slot and stack.
    const a = rects.find((r) => r.series === 0 && r.point === 0)!;
    const b = rects.find((r) => r.series === 1 && r.point === 0)!;
    expect(b.box.x).toBeCloseTo(a.box.x, 5);
    expect(b.box.width).toBeCloseTo(a.box.width, 5);
    // Series 0 is 4 high and series 1 is 2 high over values [4,8,6]/[2,3,5].
    expect(a.box.height).toBeCloseTo(b.box.height * 2, 0);
    expect(b.box.y + b.box.height).toBeCloseTo(a.box.y, 0);
    // The line overlay keeps raw values (3 points, 2 segments) and is not
    // included in either stack.
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    expect(markers).toHaveLength(3);
    expect(
      scene.primitives.filter((p) => p.kind === "line" && p.series === 2),
    ).toHaveLength(2);
    const stackedTop = Math.min(a.box.y, b.box.y);
    expect(markers[2]!.center.y).toBeLessThan(stackedTop);
  });

  it("projects horizontal bars with a line overlay on the shared axis", () => {
    const parsed = parseNativeChart(combo({ barDir: "bar" }));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.direction).toBe("bar");
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    expect(scene.orientation).toBe("horizontal");
    const rects = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    expect(rects).toHaveLength(6);
    // Horizontal bars span along x and are split only between the column
    // series; adjacent slots move down the category axis.
    const first = rects.find((r) => r.series === 0 && r.point === 0)!;
    const second = rects.find((r) => r.series === 1 && r.point === 0)!;
    expect(second.box.y).toBeCloseTo(first.box.y + first.box.height, 5);
    expect(
      scene.primitives.filter((p) => p.kind === "line" && p.series === 2),
    ).toHaveLength(2);
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    expect(markers).toHaveLength(3);
    // Line points sit on category centres and move along the value axis.
    const categoryCenter =
      (first.box.y +
        first.box.height / 2 +
        second.box.y +
        second.box.height / 2) /
      2;
    expect(markers[0]!.center.y).toBeCloseTo(categoryCenter);
    expect(markers[1]!.center.x).toBeGreaterThan(markers[0]!.center.x);
    expect(markers[2]!.center.x).toBeGreaterThan(markers[1]!.center.x);
  });

  it("normalizes percent-stacked bars while keeping the line on its own domain", () => {
    const parsed = parseNativeChart(combo({ barGrouping: "percentStacked" }));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.grouping).toBe("percentStacked");
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    const rects = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    // Each category's stacked bars fill the full 0..100% plot height.
    for (const point of [0, 1, 2]) {
      const bars = rects.filter((r) => r.point === point);
      expect(bars).toHaveLength(2);
      expect(bars[0]!.box.height + bars[1]!.box.height).toBeCloseTo(
        scene.plot.height,
        3,
      );
    }
    // Category 0 totals 6 (4 + 2), so the first bar takes two thirds.
    const first = rects.find((r) => r.series === 0 && r.point === 0)!;
    expect(first.box.height).toBeCloseTo((scene.plot.height * 4) / 6, 3);
    // The raw line values (5, 7, 9) do not distort the percent domain; they
    // lie above the plot and are clipped by the painter.
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    expect(markers).toHaveLength(3);
    expect(markers.every((m) => m.center.y < scene.plot.y)).toBe(true);
  });

  it("percent-stacks bars on the primary axis while the line uses the secondary axis", () => {
    const xml = combo({
      barGrouping: "percentStacked",
      lineAxes: '<c:axId val="3"/><c:axId val="4"/>',
      secondary:
        '<c:catAx><c:axId val="3"/><c:delete val="1"/></c:catAx><c:valAx><c:axId val="4"/><c:scaling><c:max val="20"/><c:min val="0"/></c:scaling></c:valAx>',
    });
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    // Line values (up to 9) would expand a shared 0..1 domain if mixed in.
    expect(Math.max(...scene.ticks.map((t) => t.value))).toBeCloseTo(1, 5);
    const rects = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    const pointZero = rects.filter((r) => r.point === 0);
    expect(pointZero[0]!.box.height + pointZero[1]!.box.height).toBeCloseTo(
      scene.plot.height,
      3,
    );
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    // Values 5, 7, 9 on the 0..20 secondary axis sit around 25%–45% up.
    expect(
      markers.every((m) => m.center.y > scene.plot.y + scene.plot.height * 0.5),
    ).toBe(true);
  });

  it("projects horizontal bars with a secondary-axis line", () => {
    const parsed = parseNativeChart(
      combo({
        barDir: "bar",
        lineAxes: '<c:axId val="3"/><c:axId val="4"/>',
        secondary:
          '<c:catAx><c:axId val="3"/><c:delete val="1"/></c:catAx><c:valAx><c:axId val="4"/><c:scaling><c:max val="20"/><c:min val="0"/></c:scaling><c:numFmt formatCode="0.0" sourceLinked="0"/></c:valAx>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.direction).toBe("bar");
    expect(parsed.chart.secondaryAxis).toEqual({
      scale: { min: 0, max: 20 },
      numberFormat: "0.0",
    });
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    expect(scene.orientation).toBe("horizontal");
    // Primary bars still use their own 0..8 scale, not the line's 0..20 axis.
    expect(Math.max(...scene.ticks.map((t) => t.value))).toBeCloseTo(8, 5);
    expect(scene.secondaryTicks!.map((t) => t.value)).toContain(20);
    const rects = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    const firstBar = rects.find((r) => r.series === 0 && r.point === 0)!;
    expect(firstBar.box.x).toBeCloseTo(scene.plot.x, 5);
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    // Values 5, 7, 9 on the 0..20 secondary axis sit along the lower fifth
    // to under half of the plot width.
    expect(markers).toHaveLength(3);
    expect(
      markers.every(
        (m) =>
          m.center.x > scene.plot.x + scene.plot.width * 0.2 &&
          m.center.x < scene.plot.x + scene.plot.width * 0.5,
      ),
    ).toBe(true);
  });

  it("reserves top room and paints secondary tick labels for horizontal combos", () => {
    const parsed = parseNativeChart(
      combo({
        barDir: "bar",
        lineAxes: '<c:axId val="3"/><c:axId val="4"/>',
        secondary:
          '<c:catAx><c:axId val="3"/><c:delete val="1"/></c:catAx><c:valAx><c:axId val="4"/><c:scaling><c:max val="20"/><c:min val="0"/></c:scaling><c:numFmt formatCode="0.0" sourceLinked="0"/></c:valAx>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 480, 300, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const { scene } = decorated;
    const topLabels = scene.textRuns.filter(
      (t) => t.role === "tick" && t.box.y + t.box.height <= scene.plot.y,
    );
    expect(topLabels.map((t) => t.text)).toContain("20.0");
    expect(scene.textRuns.some((t) => t.text === "c0")).toBe(true);
    expect(
      scene.rules.some(
        (r) =>
          r.kind === "axis" &&
          r.from.x === scene.plot.x &&
          r.to.x === scene.plot.x + scene.plot.width &&
          r.from.y === scene.plot.y &&
          r.to.y === scene.plot.y,
      ),
    ).toBe(true);
  });
});

describe("OX-021 W area + line combo", () => {
  it("projects filled area series with a line overlay on shared axes", () => {
    const parsed = parseNativeChart(areaCombo());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.kind).toBe("areaChart");
    expect(parsed.chart.series.map((s) => s.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const prims = layout.scene.primitives;
    const polygons = prims.filter(
      (p): p is Extract<typeof p, { kind: "polygon" }> => p.kind === "polygon",
    );
    expect(polygons.map((p) => p.series)).toEqual([0, 1]);
    expect(
      prims.filter((p) => p.kind === "polygon" && p.series === 2),
    ).toHaveLength(0);
    expect(
      prims.filter((p) => p.kind === "line" && p.series === 2),
    ).toHaveLength(2);
    expect(
      prims.filter((p) => p.kind === "marker" && p.series === 2),
    ).toHaveLength(3);
  });

  it("stacks areas under an unstacked line overlay", () => {
    const parsed = parseNativeChart(areaCombo({ areaGrouping: "stacked" }));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.grouping).toBe("stacked");
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    const polygons = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "polygon" }> => p.kind === "polygon",
    );
    expect(polygons).toHaveLength(2);
    // Series 1 starts at the top of series 0 for the first category.
    expect(polygons[1]!.points[5]!.y).toBeCloseTo(polygons[0]!.points[0]!.y, 3);
    // The line keeps raw values (5 at category 0) and is not stacked on
    // top of the area total (4 + 2 = 6).
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    expect(markers).toHaveLength(3);
    expect(markers[0]!.center.y).toBeGreaterThan(polygons[1]!.points[0]!.y);
  });

  it("percent-stacks areas while keeping the line on its own domain", () => {
    const parsed = parseNativeChart(
      areaCombo({ areaGrouping: "percentStacked" }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.grouping).toBe("percentStacked");
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    expect(Math.max(...scene.ticks.map((t) => t.value))).toBeCloseTo(1, 5);
    const polygons = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "polygon" }> => p.kind === "polygon",
    );
    // Category 0 totals 6 (4 + 2): series 0 fills two thirds of the plot and
    // series 1 fills the remaining third up to the top.
    const bottom = scene.plot.y + scene.plot.height;
    expect(polygons[0]!.points[5]!.y).toBeCloseTo(bottom, 3);
    expect(polygons[0]!.points[0]!.y).toBeCloseTo(
      scene.plot.y + scene.plot.height * (1 - 4 / 6),
      3,
    );
    expect(polygons[1]!.points[0]!.y).toBeCloseTo(scene.plot.y, 3);
    expect(polygons[1]!.points[5]!.y).toBeCloseTo(polygons[0]!.points[0]!.y, 3);
    // Raw line values 5, 7, 9 exceed the 0..1 domain and sit above the plot.
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    expect(markers).toHaveLength(3);
    expect(markers.every((m) => m.center.y < scene.plot.y)).toBe(true);
  });

  it("uses the line's secondary value axis over an area base", () => {
    const parsed = parseNativeChart(
      areaCombo({
        lineAxes: '<c:axId val="3"/><c:axId val="4"/>',
        secondary:
          '<c:catAx><c:axId val="3"/><c:delete val="1"/></c:catAx><c:valAx><c:axId val="4"/><c:scaling><c:max val="20"/><c:min val="0"/></c:scaling></c:valAx>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.secondaryAxis?.scale).toEqual({ min: 0, max: 20 });
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    const mid = scene.plot.y + scene.plot.height / 2;
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    // Values 5, 7, 9 on the 0..20 secondary axis sit in the lower half.
    expect(markers).toHaveLength(3);
    expect(markers.every((m) => m.center.y > mid)).toBe(true);
  });

  it("stays opaque for invalid area grouping or colliding axes", () => {
    for (const options of [
      { areaGrouping: "clustered" },
      { lineAxes: '<c:axId val="3"/><c:axId val="2"/>' },
    ]) {
      const parsed = parseNativeChart(areaCombo(options));
      expect(parsed.kind).toBe("opaque");
    }
  });
});

describe("OX-021 V secondary value axis", () => {
  const SECONDARY =
    '<c:catAx><c:axId val="3"/><c:delete val="1"/></c:catAx><c:valAx><c:axId val="4"/><c:scaling><c:max val="20"/><c:min val="0"/></c:scaling><c:numFmt formatCode="0.0" sourceLinked="0"/></c:valAx>';
  const xml = combo({
    lineAxes: '<c:axId val="3"/><c:axId val="4"/>',
    secondary: SECONDARY,
  });

  it("projects the line against its own value axis", () => {
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.series.map((s) => s.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(parsed.chart.secondaryAxis).toEqual({
      scale: { min: 0, max: 20 },
      numberFormat: "0.0",
    });
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const { scene } = layout;
    expect(scene.secondaryTicks?.length).toBeGreaterThan(1);
    expect(scene.secondaryTicks!.map((t) => t.value)).toContain(20);
    // Values 5,7,9 on a 0..20 axis sit above the middle; the same values on
    // the primary 0..~9 axis would sit at the very top.
    const markers = scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "marker" }> =>
        p.kind === "marker" && p.series === 2,
    );
    const mid = scene.plot.y + scene.plot.height / 2;
    expect(markers).toHaveLength(3);
    expect(markers.every((m) => m.center.y > scene.plot.y + 1)).toBe(true);
    expect(markers[2]!.center.y).toBeGreaterThan(scene.plot.y);
    expect(markers[0]!.center.y).toBeGreaterThan(mid - 0.001);
  });

  it("reserves room and paints right-hand tick labels", () => {
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 480, 300, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const { scene } = decorated;
    const rightLabels = scene.textRuns.filter(
      (t) => t.box.x >= scene.plot.x + scene.plot.width,
    );
    expect(rightLabels.map((t) => t.text)).toContain("20.0");
    expect(scene.plot.x + scene.plot.width).toBeLessThan(480 - 8 - 10);
  });
});
