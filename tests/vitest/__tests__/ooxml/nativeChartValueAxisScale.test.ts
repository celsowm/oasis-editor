import { describe, expect, it } from "vitest";
import {
  isValidValueAxisScale,
  parseNativeChart,
  type NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
import { serializeNativeChartXml } from "@/export/docx/nativeChartXml.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import { updateSelectedNativeChartProperties } from "@/core/commands/nativeChartData.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";

function cache<T>(values: T[]) {
  return { count: values.length, points: values.map((value, index) => ({ index, value })) };
}

const base: NativeChartModel = {
  kind: "barChart",
  direction: "col",
  axisIds: ["50000001", "50000002"],
  series: [
    { index: 0, order: 0, name: "S", categories: cache(["a", "b"]), values: cache([10, 20]) },
  ],
};

function scene(model: NativeChartModel) {
  const r = layoutNativeChart(model, 400, 300);
  if (r.kind !== "scene") throw Error(r.reason);
  return r.scene;
}

function selectedChart(): EditorState {
  const paragraph = createEditorParagraphFromRuns([{ text: "Before" }]);
  const b = createEditorStateFromDocument(createEditorDocument([paragraph]));
  const inserted = insertNativeChartAtSelection(
    {
      ...b,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 6),
        focus: paragraphOffsetToPosition(paragraph, 6),
      },
    },
    { kind: "barChart" },
  );
  const p = getParagraphs(inserted)[0]!;
  const offset = p.runs
    .slice(0, p.runs.findIndex((r) => r.kind === "nativeChart"))
    .reduce((n, r) => n + r.text.length, 0);
  return {
    ...inserted,
    selection: {
      anchor: paragraphOffsetToPosition(p, offset),
      focus: paragraphOffsetToPosition(p, offset + 1),
    },
  };
}

describe("OX-021 V value axis scale", () => {
  it("validates scales", () => {
    expect(isValidValueAxisScale({ min: 0, max: 100, majorUnit: 25 })).toBe(true);
    expect(isValidValueAxisScale({ min: 5, max: 5 })).toBe(false);
    expect(isValidValueAxisScale({ majorUnit: 0 })).toBe(false);
    expect(isValidValueAxisScale({ min: Number.NaN })).toBe(false);
    expect(isValidValueAxisScale({ min: 0, max: 1e9, majorUnit: 1 })).toBe(false);
  });

  it("lays out explicit bounds and major unit", () => {
    const auto = scene(base);
    const fixed = scene({ ...base, valueAxisScale: { min: 0, max: 100, majorUnit: 25 } });
    expect(fixed.ticks.map((t) => t.value)).toEqual([0, 25, 50, 75, 100]);
    expect(fixed.ticks).not.toEqual(auto.ticks);
    // A value of 20 now sits at 20% of the plot height.
    const bar = fixed.primitives.find(
      (p) => p.kind === "rect" && p.point === 1,
    );
    if (!bar || bar.kind !== "rect") throw Error("bar");
    expect(bar.box.height / fixed.plot.height).toBeCloseTo(0.2, 2);
    // Invalid scales fall back to automatic.
    expect(scene({ ...base, valueAxisScale: { min: 9, max: 1 } }).ticks).toEqual(
      auto.ticks,
    );
  });

  it("serializes and reparses min/max/majorUnit in schema order", () => {
    const xml = serializeNativeChartXml({
      ...base,
      valueAxisScale: { min: 0, max: 100, majorUnit: 25 },
    });
    expect(xml).toContain(
      '<c:scaling><c:orientation val="minMax"/><c:max val="100"/><c:min val="0"/></c:scaling>',
    );
    expect(xml).toContain('<c:majorUnit val="25"/>');
    expect(xml.indexOf("<c:crossBetween")).toBeLessThan(xml.indexOf("<c:majorUnit"));
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.valueAxisScale).toEqual({ min: 0, max: 100, majorUnit: 25 });
    expect(
      serializeNativeChartXml(base),
    ).not.toContain("<c:majorUnit");
  });

  it("updates the authored chart atomically and rejects invalid scales", () => {
    const state = selectedChart();
    const next = updateSelectedNativeChartProperties(state, {
      valueAxisScale: { min: 0, max: 50 },
    });
    expect(next).not.toBe(state);
    const run = getParagraphs(next)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw Error("run");
    expect(run.nativeChart.model.valueAxisScale).toEqual({ min: 0, max: 50 });
    expect(
      updateSelectedNativeChartProperties(next, { valueAxisScale: { min: 0, max: 50 } }),
    ).toBe(next);
    expect(
      updateSelectedNativeChartProperties(state, { valueAxisScale: { min: 5, max: 1 } }),
    ).toBe(state);
    const cleared = updateSelectedNativeChartProperties(next, { valueAxisScale: null });
    const run2 = getParagraphs(cleared)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run2 || run2.kind !== "nativeChart") throw Error("run");
    expect(run2.nativeChart.model.valueAxisScale).toBeUndefined();
  });

  it("supports logarithmic axes and rejects non-positive data", () => {
    const logModel: NativeChartModel = {
      ...base,
      series: [
        { index: 0, order: 0, name: "S", categories: cache(["a", "b", "c"]), values: cache([5, 50, 5000]) },
      ],
      valueAxisScale: { logBase: 10 },
    };
    const s = scene(logModel);
    expect(s.ticks.map((t) => t.value)).toEqual([1, 10, 100, 1000, 10000]);
    // Equal ratios are equally spaced.
    const gap = (i: number) => s.ticks[i]!.position - s.ticks[i + 1]!.position;
    expect(gap(0)).toBeCloseTo(gap(2), 5);
    const bad = layoutNativeChart(
      { ...logModel, series: [{ ...logModel.series[0]!, values: cache([5, 0, 3]) }] },
      400,
      300,
    );
    expect(bad.kind).toBe("unsupported");
    expect(isValidValueAxisScale({ logBase: 1 })).toBe(false);
    expect(isValidValueAxisScale({ logBase: 10, min: 0 })).toBe(false);
    expect(isValidValueAxisScale({ logBase: 10, majorUnit: 5 })).toBe(false);
    const xml = serializeNativeChartXml(logModel);
    expect(xml).toContain(
      '<c:scaling><c:logBase val="10"/><c:orientation val="minMax"/></c:scaling>',
    );
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.valueAxisScale).toEqual({ logBase: 10 });
    // The default authored chart has data > 0, so the command accepts a log axis.
    const state = selectedChart();
    const next = updateSelectedNativeChartProperties(state, {
      valueAxisScale: { logBase: 10 },
    });
    expect(next).not.toBe(state);
  });
});

describe("OX-021 V linear trendline", () => {
  const line: NativeChartModel = {
    ...base,
    series: [
      {
        index: 0,
        order: 0,
        name: "S",
        categories: cache(["a", "b", "c", "d"]),
        values: cache([2, 4, 6, 8]),
        trendline: { kind: "linear" },
      },
    ],
  };

  it("draws a least-squares line across the first and last points", () => {
    const s = scene(line);
    const lines = s.primitives.filter((p) => p.kind === "line");
    expect(lines).toHaveLength(1);
    const t = lines[0]!;
    if (t.kind !== "line") throw Error("line");
    const bars = s.primitives.filter((p) => p.kind === "rect");
    // Perfectly linear data: the fitted ends sit at the bar tops.
    expect(t.from.y).toBeCloseTo((bars[0] as { box: { y: number } }).box.y, 3);
    expect(t.to.y).toBeCloseTo((bars[3] as { box: { y: number } }).box.y, 3);
    expect(scene({ ...line, series: [{ ...line.series[0]!, trendline: undefined }] })
      .primitives.some((p) => p.kind === "line")).toBe(false);
    expect(
      scene({ ...line, grouping: "stacked" }).primitives.some((p) => p.kind === "line"),
    ).toBe(false);
  });

  it("round-trips through ChartML and toggles via the command", () => {
    const xml = serializeNativeChartXml(line);
    expect(xml).toContain('<c:trendline><c:trendlineType val="linear"/>');
    expect(xml.indexOf("<c:trendline")).toBeLessThan(xml.indexOf("<c:cat>"));
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.series[0]?.trendline).toEqual({ kind: "linear" });

    const state = selectedChart();
    const on = updateSelectedNativeChartProperties(state, {
      trendline: { series: 0, enabled: true },
    });
    expect(on).not.toBe(state);
    expect(
      updateSelectedNativeChartProperties(on, { trendline: { series: 0, enabled: true } }),
    ).toBe(on);
    expect(
      updateSelectedNativeChartProperties(state, { trendline: { series: 99, enabled: true } }),
    ).toBe(state);
    const off = updateSelectedNativeChartProperties(on, {
      trendline: { series: 0, enabled: false },
    });
    const run = getParagraphs(off)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw Error("run");
    expect(run.nativeChart.model.series[0]?.trendline).toBeUndefined();
  });
});

describe("OX-021 U chart area fill", () => {
  it("round-trips, resolves into the shared paper colour and applies via command", async () => {
    const { resolveChartStyle } = await import("@/ooxml/word/nativeChartPreviewStyle.js");
    const model: NativeChartModel = { ...base, style: { areaFill: "#FFF2CC" } };
    const xml = serializeNativeChartXml(model);
    expect(xml).toContain(
      '</c:chart><c:spPr><a:solidFill><a:srgbClr val="FFF2CC"/></a:solidFill></c:spPr></c:chartSpace>',
    );
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.style?.areaFill).toBe("#FFF2CC");
    expect(resolveChartStyle(undefined, parsed.chart).paperColor).toBe("#FFF2CC");
    expect(resolveChartStyle(undefined, base).paperColor).toBe("#ffffff");

    const state = selectedChart();
    expect(updateSelectedNativeChartProperties(state, { areaFill: "red" })).toBe(state);
    const on = updateSelectedNativeChartProperties(state, { areaFill: "#ddebf7" });
    expect(on).not.toBe(state);
    expect(
      updateSelectedNativeChartProperties(on, { areaFill: "#ddebf7" }),
    ).toBe(on);
    const off = updateSelectedNativeChartProperties(on, { areaFill: null });
    const run = getParagraphs(off)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw Error("run");
    expect(run.nativeChart.model.style?.areaFill).toBeUndefined();
  });
});

describe("OX-021 V fixed-value error bars", () => {
  const withBars: NativeChartModel = {
    ...base,
    series: [
      {
        index: 0,
        order: 0,
        name: "S",
        categories: cache(["a", "b"]),
        values: cache([10, 20]),
        errorBars: { kind: "fixedVal", value: 5 },
      },
    ],
  };

  it("draws a stem and two caps per point at value +/- the error", () => {
    const s = scene(withBars);
    const lines = s.primitives.filter((p) => p.kind === "line");
    expect(lines).toHaveLength(6);
    const stem = lines[0]!;
    if (stem.kind !== "line") throw Error("line");
    expect(stem.from.x).toBe(stem.to.x);
    expect(stem.to.y).toBeGreaterThan(stem.from.y);
    expect(
      scene({ ...withBars, grouping: "stacked" }).primitives.some((p) => p.kind === "line"),
    ).toBe(false);
  });

  it("round-trips ChartML and applies through the command", () => {
    const xml = serializeNativeChartXml(withBars);
    expect(xml).toContain('<c:errValType val="fixedVal"/>');
    expect(xml).toContain('<c:val val="5"/>');
    expect(xml.indexOf("<c:errBars")).toBeLessThan(xml.indexOf("<c:cat>"));
    const parsed = parseNativeChart(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.series[0]?.errorBars).toEqual({ kind: "fixedVal", value: 5 });

    const state = selectedChart();
    for (const bad of [0, -1, Number.NaN]) {
      expect(
        updateSelectedNativeChartProperties(state, { errorBars: { series: 0, value: bad } }),
      ).toBe(state);
    }
    const on = updateSelectedNativeChartProperties(state, {
      errorBars: { series: 0, value: 2 },
    });
    expect(on).not.toBe(state);
    expect(
      updateSelectedNativeChartProperties(on, { errorBars: { series: 0, value: 2 } }),
    ).toBe(on);
    const off = updateSelectedNativeChartProperties(on, {
      errorBars: { series: 0, value: null },
    });
    const run = getParagraphs(off)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw Error("run");
    expect(run.nativeChart.model.series[0]?.errorBars).toBeUndefined();
  });
});
