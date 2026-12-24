import { describe, expect, it } from "vitest";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';

const numLit = (tag: string, values: (number | null)[]): string =>
  `<c:${tag}><c:numLit><c:ptCount val="${values.length}"/>${values
    .map((v, i) =>
      v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`,
    )
    .join("")}</c:numLit></c:${tag}>`;

const ser = (
  idx: number,
  name: string,
  values: (number | null)[],
  categories = ["Mon", "Tue"],
): string =>
  `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/><c:tx><c:v>${name}</c:v></c:tx>` +
  `<c:cat><c:strLit><c:ptCount val="${categories.length}"/>${categories
    .map((label, i) => `<c:pt idx="${i}"><c:v>${label}</c:v></c:pt>`)
    .join("")}</c:strLit></c:cat>${numLit("val", values)}</c:ser>`;

function stockXml(
  series: { name: string; values: (number | null)[] }[],
  options: { hiLowLines?: boolean; upDownBars?: boolean } = {},
): string {
  const lines = (options.hiLowLines ?? true) ? "<c:hiLowLines/>" : "";
  const bars =
    (options.upDownBars ?? true)
      ? '<c:upDownBars><c:gapWidth val="150"/><c:upBars/><c:downBars/></c:upDownBars>'
      : "";
  return (
    `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea><c:stockChart>` +
    series.map((item, i) => ser(i, item.name, item.values)).join("") +
    lines +
    bars +
    '<c:axId val="1"/><c:axId val="2"/></c:stockChart>' +
    '<c:catAx><c:axId val="1"/></c:catAx><c:valAx><c:axId val="2"/></c:valAx>' +
    "</c:plotArea></c:chart></c:chartSpace>"
  );
}

const ohlc = [
  { name: "Open", values: [10, 12] },
  { name: "High", values: [14, 15] },
  { name: "Low", values: [9, 11] },
  { name: "Close", values: [13, 11.5] },
];

function scene(xml: string) {
  const parsed = parseNativeChart(xml);
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 480, 300);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return { model: parsed.chart, scene: layout.scene };
}

describe("OX-021 W stock projection", () => {
  it("projects HLC and OHLC stock metadata", () => {
    const ohlcModel = scene(stockXml(ohlc)).model;
    expect(ohlcModel.kind).toBe("stockChart");
    expect(ohlcModel.stock).toEqual({
      kind: "ohlc",
      hiLowLines: true,
      upDownBars: true,
    });
    const hlc = scene(stockXml(ohlc.slice(1), { upDownBars: false })).model;
    expect(hlc.stock).toEqual({
      kind: "hlc",
      hiLowLines: true,
      upDownBars: false,
    });
  });

  it("draws high-low wicks and open-close bodies per category", () => {
    const { scene: s } = scene(stockXml(ohlc));
    const lines = s.primitives.filter(
      (p): p is Extract<typeof p, { kind: "line" }> => p.kind === "line",
    );
    const rects = s.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    expect(lines).toHaveLength(2);
    expect(rects).toHaveLength(2);
    const range = 15 - 9;
    const expectedY = (pos: number): number =>
      s.plot.y + ((15 - pos) / range) * s.plot.height;
    expect(lines[0]!.from.y).toBeCloseTo(expectedY(14), 3);
    expect(lines[0]!.to.y).toBeCloseTo(expectedY(9), 3);
    expect(lines[1]!.from.y).toBeCloseTo(expectedY(15), 3);
    expect(lines[1]!.to.y).toBeCloseTo(expectedY(11), 3);
    // First candle is up (close 13 > open 10), second is down.
    expect(rects[0]!.box.height).toBeCloseTo(
      ((13 - 10) / range) * s.plot.height,
      3,
    );
    expect(rects[1]!.box.height).toBeCloseTo(
      ((12 - 11.5) / range) * s.plot.height,
      3,
    );
    expect(rects[0]!.point).toBe(0);
    expect(rects[1]!.point).toBe(1);
  });

  it("draws HLC wicks and close ticks without bodies", () => {
    const { scene: s } = scene(stockXml(ohlc.slice(1), { upDownBars: false }));
    const lines = s.primitives.filter((p) => p.kind === "line");
    expect(lines).toHaveLength(4);
    expect(s.primitives.some((p) => p.kind === "rect")).toBe(false);
  });

  it("resolves price roles from series names regardless of order", () => {
    const reordered = [
      { name: "Close", values: [13] },
      { name: "High", values: [14] },
      { name: "Open", values: [10] },
      { name: "Low", values: [9] },
    ];
    const parsed = parseNativeChart(stockXml(reordered));
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const rect = layout.scene.primitives.find((p) => p.kind === "rect");
    if (!rect || rect.kind !== "rect") throw Error("missing body");
    expect(rect.box.height).toBeCloseTo(
      ((13 - 10) / (14 - 9)) * layout.scene.plot.height,
      3,
    );
  });

  it("paints category labels and legend in the decorated scene", () => {
    const parsed = parseNativeChart(
      stockXml(ohlc).replace(
        "</c:chart>",
        '<c:legend><c:legendPos val="b"/></c:legend></c:chart>',
      ),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 480, 300, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const texts = decorated.scene.textRuns.map((run) => run.text);
    expect(texts).toContain("Mon");
    expect(texts).toContain("High");
    expect(texts).toContain("Close");
  });

  it("stays opaque for unsupported series counts and surface/3D charts", () => {
    const two = parseNativeChart(stockXml(ohlc.slice(0, 2)));
    expect(two.kind).toBe("opaque");
    if (two.kind === "opaque") {
      expect(two.reason).toBe("stock-needs-three-or-four-series");
    }
    const surface = parseNativeChart(
      `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:plotArea><c:surface3DChart><c:axId val="1"/><c:axId val="2"/><c:axId val="3"/></c:surface3DChart></c:plotArea></c:chart></c:chartSpace>`,
    );
    expect(surface).toEqual({
      kind: "opaque",
      reason: "unsupported-3d-or-surface-chart",
    });
  });
});
