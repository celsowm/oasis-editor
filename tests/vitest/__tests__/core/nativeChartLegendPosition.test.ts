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

describe("OX-021 N native chart legend position (setNativeChartLegendPosition)", () => {
  it("sets legend position to bottom", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      legendPosition: "b",
    });
    expect(selectedChartModel(next).legendPosition).toBe("b");
  });

  it("sets legend position to right", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      legendPosition: "r",
    });
    expect(selectedChartModel(next).legendPosition).toBe("r");
  });

  it("removes legend position when null is passed", () => {
    const state = updateSelectedNativeChartProperties(selectedChartState(), {
      legendPosition: "b",
    });
    const next = updateSelectedNativeChartProperties(state, {
      legendPosition: null,
    });
    expect(selectedChartModel(next).legendPosition).toBeUndefined();
  });

  it("is a no-op when legend position is unchanged", () => {
    const state = selectedChartState();
    const withPos = updateSelectedNativeChartProperties(state, {
      legendPosition: "b",
    });
    const sameAgain = updateSelectedNativeChartProperties(withPos, {
      legendPosition: "b",
    });
    expect(sameAgain).toBe(withPos);
  });

  it("preserves other model properties when changing legend position", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      legendPosition: "l",
    });
    const before = selectedChartModel(state);
    const after = selectedChartModel(next);
    expect(after.kind).toBe(before.kind);
    expect(after.title).toBe(before.title);
    expect(after.axisIds).toEqual(before.axisIds);
    expect(after.series).toHaveLength(before.series.length);
    expect(after.legendPosition).toBe("l");
  });

  it("returns same state when no chart is selected", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const next = updateSelectedNativeChartProperties(base, {
      legendPosition: "b",
    });
    expect(next).toBe(base);
  });
});
