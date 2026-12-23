import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const labels = ["Speed", "Power", "Range", "Armor"];
const ser = (idx: number, values: number[]): string =>
  `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/><c:cat><c:strLit><c:ptCount val="${values.length}"/>${labels
    .slice(0, values.length)
    .map((l, i) => `<c:pt idx="${i}"><c:v>${l}</c:v></c:pt>`)
    .join("")}</c:strLit></c:cat><c:val><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("")}</c:numLit></c:val></c:ser>`;
const radarXml = (style: string, values: number[][]): string =>
  `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea><c:radarChart><c:radarStyle val="${style}"/>${values
    .map((v, i) => ser(i, v))
    .join(
      "",
    )}<c:axId val="1"/><c:axId val="2"/></c:radarChart><c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx></c:plotArea></c:chart></c:chartSpace>`;

function scene(style: string, values: number[][]) {
  const parsed = parseNativeChart(radarXml(style, values));
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 400, 300);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return { model: parsed.chart, scene: layout.scene };
}

describe("OX-021 W radar projection", () => {
  it("projects the family and its style", () => {
    const { model } = scene("filled", [[3, 4, 2, 5]]);
    expect(model.kind).toBe("radarChart");
    expect(model.radarStyle).toBe("filled");
  });

  it("puts categories on evenly spaced spokes, first at 12 o'clock", () => {
    const { scene: s } = scene("standard", [[3, 4, 2, 5]]);
    const radar = s.radar!;
    expect(radar.spokes.map((sp) => sp.text)).toEqual(labels);
    expect(radar.spokes[0]!.end.x).toBeCloseTo(radar.center.x, 5);
    expect(radar.spokes[0]!.end.y).toBeLessThan(radar.center.y);
    expect(radar.spokes[1]!.end.x).toBeGreaterThan(radar.center.x);
    expect(radar.rings.length).toBeGreaterThan(1);
  });

  it("closes one polygon outline per series, larger values farther out", () => {
    const { scene: s } = scene("standard", [
      [5, 5, 5, 5],
      [1, 1, 1, 1],
    ]);
    const lines = (series: number) =>
      s.primitives.filter((p) => p.kind === "line" && p.series === series);
    expect(lines(0)).toHaveLength(4);
    expect(lines(1)).toHaveLength(4);
    const center = s.radar!.center;
    const reach = (series: number): number => {
      const first = lines(series)[0]! as Extract<
        (typeof s.primitives)[number],
        { kind: "line" }
      >;
      return Math.hypot(first.from.x - center.x, first.from.y - center.y);
    };
    expect(reach(0)).toBeGreaterThan(reach(1) * 2);
  });

  it("fills for the filled style and marks for the marker style", () => {
    const filled = scene("filled", [[3, 4, 2, 5]]).scene.primitives;
    expect(filled.some((p) => p.kind === "polygon")).toBe(true);
    const marked = scene("marker", [[3, 4, 2, 5]]).scene.primitives;
    expect(marked.filter((p) => p.kind === "marker")).toHaveLength(4);
    const plain = scene("standard", [[3, 4, 2, 5]]).scene.primitives;
    expect(plain.some((p) => p.kind === "polygon" || p.kind === "marker")).toBe(
      false,
    );
  });

  it("paints rings, spokes and category labels in the decorated scene", () => {
    const { model } = scene("standard", [[3, 4, 2, 5]]);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(model, 400, 300, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const texts = decorated.scene.textRuns.map((t) => t.text);
    for (const label of labels) expect(texts).toContain(label);
    expect(decorated.scene.rules.length).toBeGreaterThan(8);
  });

  it("rejects a radar with fewer than three categories", () => {
    const parsed = parseNativeChart(
      radarXml("standard", [[1, 2]]),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 400, 300);
    expect(layout.kind).toBe("unsupported");
  });
});
