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
});
