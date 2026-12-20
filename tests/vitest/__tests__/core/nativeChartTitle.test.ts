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
  UpdateNativeChartPropertiesOptions,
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
  const base = createEditorStateFromDocument(
    createEditorDocument([paragraph]),
  );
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

describe("OX-021 M native chart title (setNativeChartTitle)", () => {
  it("sets a custom chart title", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      title: "Quarterly Revenue",
    });
    expect(selectedChartModel(next).title).toBe("Quarterly Revenue");
  });

  it("removes the title when null is passed", () => {
    const state = updateSelectedNativeChartProperties(
      selectedChartState(),
      { title: "Quarterly Revenue" },
    );
    const next = updateSelectedNativeChartProperties(state, { title: null });
    expect(selectedChartModel(next).title).toBeUndefined();
  });

  it("is a no-op when title is unchanged", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      title: state.selection.focus.offset === 0 ? "Untouched" : "Untouched",
    });
    // First apply a title, then re-apply the same one: should no-op.
    const withTitle = updateSelectedNativeChartProperties(state, {
      title: "My Chart",
    });
    const sameAgain = updateSelectedNativeChartProperties(withTitle, {
      title: "My Chart",
    });
    expect(sameAgain).toBe(withTitle);
  });

  it("preserves other model properties when changing title", () => {
    const state = selectedChartState();
    const next = updateSelectedNativeChartProperties(state, {
      title: "New Title",
    });
    const before = selectedChartModel(state);
    const after = selectedChartModel(next);
    expect(after.kind).toBe(before.kind);
    expect(after.legendPosition).toBe(before.legendPosition);
    expect(after.axisIds).toEqual(before.axisIds);
    expect(after.series).toHaveLength(before.series.length);
    expect(after.title).toBe("New Title");
  });

  it("returns same state when no chart is selected", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "plain text" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const options: UpdateNativeChartPropertiesOptions = {
      title: "Any Title",
    };
    const next = updateSelectedNativeChartProperties(base, options);
    expect(next).toBe(base);
  });
});
