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
  createNativeChartDataDraft,
  getSelectedAuthoredNativeChart,
  setNativeChartDataValue,
  updateSelectedNativeChartData,
} from "@/core/commands/nativeChartData.js";
import {
  getRunNativeChart,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";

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

function chartModel(state: EditorState) {
  const selected = getSelectedAuthoredNativeChart(state);
  if (!selected) throw new Error("Expected selected native chart");
  const chart = getRunNativeChart(selected.run);
  if (!chart) throw new Error("Expected authored chart");
  return chart.model;
}

describe("OX-021 L native chart edit data (chart.editData)", () => {
  it("updates a chart data value through the draft workflow", () => {
    const state = selectedChartState();
    const draft = createNativeChartDataDraft(chartModel(state));
    const edited = setNativeChartDataValue(draft, 0, 1, "99");
    const next = updateSelectedNativeChartData(state, edited);
    expect(chartModel(next).series[0]!.values.points[1]!.value).toBe(99);
  });

  it("updates multiple cells in one draft", () => {
    const state = selectedChartState();
    const draft = createNativeChartDataDraft(chartModel(state));
    let edited = setNativeChartDataValue(draft, 0, 0, "100");
    edited = setNativeChartDataValue(edited, 0, 2, "200");
    edited = setNativeChartDataValue(edited, 1, 1, "300");
    const next = updateSelectedNativeChartData(state, edited);
    const model = chartModel(next);
    expect(model.series[0]!.values.points[0]!.value).toBe(100);
    expect(model.series[0]!.values.points[2]!.value).toBe(200);
    expect(model.series[1]!.values.points[1]!.value).toBe(300);
  });

  it("keeps original value when empty string is passed", () => {
    const state = selectedChartState();
    const draft = createNativeChartDataDraft(chartModel(state));
    const edited = setNativeChartDataValue(draft, 0, 1, "");
    const next = updateSelectedNativeChartData(state, edited);
    // Empty string is ignored; original value preserved (barChart default point index 1 = 14)
    expect(chartModel(next).series[0]!.values.points[1]!.value).toBe(14);
  });

  it("is a no-op when draft produces no change", () => {
    const state = selectedChartState();
    const draft = createNativeChartDataDraft(chartModel(state));
    const next = updateSelectedNativeChartData(state, draft);
    expect(next).toBe(state);
  });

  it("returns same state when no chart is selected", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const draft = createNativeChartDataDraft(
      createDefaultNativeChartData().model,
    );
    const next = updateSelectedNativeChartData(base, draft);
    expect(next).toBe(base);
  });
});
