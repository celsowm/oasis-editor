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

function selectedChartState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "A" },
    { text: "\uFFFC", nativeChart: createDefaultNativeChartData() },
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

describe("OX-021 O native chart data labels (setNativeChartDataLabels)", () => {
  it("enables data labels with showValue", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      dataLabels: { showValue: true },
    });
    expect(selectedChartModel(next).dataLabels?.showValue).toBe(true);
  });

  it("disables data labels when showValue is false", () => {
    const state = updateSelectedNativeChartProperties(selectedChartState(), {
      dataLabels: { showValue: true },
    });
    const next = updateSelectedNativeChartProperties(state, {
      dataLabels: { showValue: false },
    });
    expect(selectedChartModel(next).dataLabels?.showValue).toBe(false);
  });

  it("removes data labels when null is passed", () => {
    const state = updateSelectedNativeChartProperties(selectedChartState(), {
      dataLabels: { showValue: true },
    });
    const next = updateSelectedNativeChartProperties(state, {
      dataLabels: null,
    });
    expect(selectedChartModel(next).dataLabels).toBeUndefined();
  });

  it("sets data label position", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      dataLabels: { showValue: true, position: "ctr" },
    });
    expect(selectedChartModel(next).dataLabels?.position).toBe("ctr");
  });

  it("is a no-op when data labels are unchanged", () => {
    const state = selectedChartState();
    const withLabels = updateSelectedNativeChartProperties(state, {
      dataLabels: { showValue: true },
    });
    const sameAgain = updateSelectedNativeChartProperties(withLabels, {
      dataLabels: { showValue: true },
    });
    expect(sameAgain).toBe(withLabels);
  });

  it("preserves other model properties when changing data labels", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      dataLabels: { showValue: true, position: "b" },
    });
    const before = selectedChartModel(state);
    const after = selectedChartModel(next);
    expect(after.kind).toBe(before.kind);
    expect(after.title).toBe(before.title);
    expect(after.axisIds).toEqual(before.axisIds);
    expect(after.series).toHaveLength(before.series.length);
    expect(after.dataLabels?.showValue).toBe(true);
    expect(after.dataLabels?.position).toBe("b");
  });

  it("returns same state when no chart is selected", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const next = updateSelectedNativeChartProperties(base, {
      dataLabels: { showValue: true },
    });
    expect(next).toBe(base);
  });
});
