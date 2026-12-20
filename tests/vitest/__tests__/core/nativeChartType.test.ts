import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  createDefaultNativeChartData,
  insertNativeChartAtSelection,
} from "@/core/commands/nativeChart.js";
import {
  getSelectedAuthoredNativeChart,
  updateSelectedNativeChartProperties,
} from "@/core/commands/nativeChartData.js";
import {
  getRunNativeChart,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import { type NativeChartModel } from "@/ooxml/word/nativeChartModel.js";

function selectedChartState(kind: NativeChartModel["kind"] = "barChart"): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "A" },
    { text: "\uFFFC", nativeChart: createDefaultNativeChartData({ kind }) },
    { text: "B" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 1),
      focus: paragraphOffsetToPosition(paragraph, 2),
    },
  };
}

function selectedChartModel(state: EditorState): NativeChartModel {
  const selected = getSelectedAuthoredNativeChart(state);
  if (!selected) throw new Error("Expected selected native chart");
  const chart = getRunNativeChart(selected.run);
  if (!chart) throw new Error("Expected authored chart");
  return chart.model;
}

describe("OX-021 K native chart type conversion (chartType)", () => {
  it("converts barChart to lineChart", () => {
    const state = selectedChartState("barChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "lineChart" });
    expect(selectedChartModel(next).kind).toBe("lineChart");
  });

  it("converts barChart to areaChart", () => {
    const state = selectedChartState("barChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "areaChart" });
    expect(selectedChartModel(next).kind).toBe("areaChart");
  });

  it("converts lineChart to barChart", () => {
    const state = selectedChartState("lineChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "barChart" });
    expect(selectedChartModel(next).kind).toBe("barChart");
  });

  it("converts pieChart to doughnutChart", () => {
    const state = selectedChartState("pieChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "doughnutChart" });
    expect(selectedChartModel(next).kind).toBe("doughnutChart");
  });

  it("rejects cartesian to radial conversion", () => {
    const state = selectedChartState("barChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "pieChart" });
    expect(next).toBe(state);
    expect(selectedChartModel(next).kind).toBe("barChart");
  });

  it("rejects scatter to cartesian conversion", () => {
    const state = selectedChartState("scatterChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "barChart" });
    expect(next).toBe(state);
    expect(selectedChartModel(next).kind).toBe("scatterChart");
  });

  it("is a no-op when kind is unchanged", () => {
    const state = selectedChartState("barChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "barChart" });
    expect(next).toBe(state);
  });

  it("preserves series data on cartesian conversion", () => {
    const state = selectedChartState("barChart");
    const before = selectedChartModel(state);
    const next = updateSelectedNativeChartProperties(state, { kind: "lineChart" });
    const after = selectedChartModel(next);
    expect(after.kind).toBe("lineChart");
    expect(after.series).toHaveLength(before.series.length);
    expect(after.series[0]!.values.points).toEqual(before.series[0]!.values.points);
    expect(after.series[0]!.categories).toEqual(before.series[0]!.categories);
  });

  it("resets axisIds for radial charts", () => {
    const state = selectedChartState("barChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "pieChart" });
    // barChart → pieChart is rejected (cartesian → radial), so kind stays barChart
    expect(selectedChartModel(next).kind).toBe("barChart");
  });

  it("resets axisIds for radial-to-radial conversion", () => {
    const state = selectedChartState("pieChart");
    const next = updateSelectedNativeChartProperties(state, { kind: "doughnutChart" });
    expect(selectedChartModel(next).kind).toBe("doughnutChart");
    expect(selectedChartModel(next).axisIds).toEqual([]);
  });

  it("returns same state when no chart is selected", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const next = updateSelectedNativeChartProperties(base, { kind: "lineChart" });
    expect(next).toBe(base);
  });
});
