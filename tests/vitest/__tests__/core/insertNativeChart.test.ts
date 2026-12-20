import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  createDefaultNativeChartData,
  createDefaultNativeChartModel,
  insertNativeChartAtSelection,
} from "@/core/commands/nativeChart.js";
import {
  getParagraphs,
  getParagraphText,
  getRunNativeChart,
  isInlineObjectRun,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import type { EditorState, EditorTextRun } from "@/core/model.js";
import { DEFAULT_NATIVE_CHART_AXIS_IDS } from "@/ooxml/word/nativeChartModel.js";

function stateWithCaret(position = 1): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "ab", styles: { bold: true } },
  ]);
  const document = createEditorDocument([paragraph]);
  const base = createEditorStateFromDocument(document);
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, position),
      focus: paragraphOffsetToPosition(paragraph, position),
    },
  };
}

function fieldRuns(): EditorTextRun[] {
  return [
    {
      id: "r1",
      text: "",
      kind: "fieldChar",
      fieldChar: { kind: "begin" },
    },
    {
      id: "r2",
      text: " PAGE ",
      kind: "fieldInstruction",
      fieldInstruction: " PAGE ",
    },
    {
      id: "r3",
      text: "",
      kind: "fieldChar",
      fieldChar: { kind: "separate" },
    },
    { id: "r4", text: "1", kind: "text" },
    { id: "r5", text: "", kind: "fieldChar", fieldChar: { kind: "end" } },
  ];
}

describe("insertNativeChartAtSelection", () => {
  it("creates a literal-cache default model per supported chart family", () => {
    for (const kind of [
      "barChart",
      "lineChart",
      "areaChart",
      "pieChart",
      "doughnutChart",
      "scatterChart",
    ] as const) {
      const data = createDefaultNativeChartData({ kind });
      expect(data.width).toBe(480);
      expect(data.height).toBe(288);
      expect(data.model.kind).toBe(kind);
      expect(data.model.title).toBe("Chart");
      expect(data.model.series.length).toBeGreaterThan(0);
      for (const series of data.model.series) {
        expect(series.values.points.length).toBeGreaterThan(0);
        expect(series.values.formula).toBeUndefined();
      }
      if (kind === "pieChart" || kind === "doughnutChart") {
        expect(data.model.axisIds).toEqual([]);
        expect(data.model.varyColors).toBe(true);
        expect(data.model.series[0]!.categories?.points.length).toBe(4);
        if (kind === "doughnutChart") expect(data.model.holeSize).toBe(50);
      } else if (kind === "scatterChart") {
        expect(data.model.axisIds).toEqual([...DEFAULT_NATIVE_CHART_AXIS_IDS]);
        expect(data.model.series[0]!.xValues?.points.length).toBe(5);
        expect(data.model.series[0]!.categories).toBeUndefined();
      } else {
        expect(data.model.axisIds).toEqual([...DEFAULT_NATIVE_CHART_AXIS_IDS]);
        expect(data.model.series[0]!.categories?.points.length).toBe(4);
        if (kind === "barChart") {
          expect(data.model.direction).toBe("col");
          expect(data.model.grouping).toBe("clustered");
        } else {
          expect(data.model.grouping).toBe("standard");
        }
      }
    }
  });

  it("falls back to a bar chart for unknown kinds and clamps extents", () => {
    expect(
      createDefaultNativeChartData({ kind: "radarChart" }).model.kind,
    ).toBe("barChart");
    const small = createDefaultNativeChartData({ width: 5, height: 5 });
    expect(small.width).toBe(120);
    expect(small.height).toBe(100);
    const large = createDefaultNativeChartData({
      width: 99999,
      height: 99999,
    });
    expect(large.width).toBe(4096);
    expect(large.height).toBe(4096);
    const invalid = createDefaultNativeChartData({
      width: Number.NaN,
      height: Number.POSITIVE_INFINITY,
    });
    expect(invalid.width).toBe(480);
    expect(invalid.height).toBe(288);
  });

  it("omits empty chart titles", () => {
    expect(
      createDefaultNativeChartModel("lineChart", "   ").title,
    ).toBeUndefined();
  });

  it("inserts an authored inline chart run inheriting run style and advancing the caret", () => {
    const initial = stateWithCaret(1);
    const next = insertNativeChartAtSelection(initial, { kind: "lineChart" });

    const paragraph = getParagraphs(next)[0]!;
    expect(getParagraphText(paragraph)).toBe("a\uFFFCb");
    const chartRun = paragraph.runs.find((run) => getRunNativeChart(run));
    expect(chartRun).toBeDefined();
    expect(chartRun!.kind).toBe("nativeChart");
    expect(isInlineObjectRun(chartRun!)).toBe(true);
    expect(chartRun!.styles?.bold).toBe(true);
    expect(getRunNativeChart(chartRun!)!.model.kind).toBe("lineChart");
    expect(positionToParagraphOffset(paragraph, next.selection.focus)).toBe(2);
    expect(next.selection.anchor).toEqual(next.selection.focus);
    // Source state is not mutated.
    expect(getParagraphText(getParagraphs(initial)[0]!)).toBe("ab");
  });

  it("replaces a non-collapsed selection with the chart run", () => {
    const paragraph = createEditorParagraphFromRuns([{ text: "abcd" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const selected: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 1),
        focus: paragraphOffsetToPosition(paragraph, 3),
      },
    };
    const next = insertNativeChartAtSelection(selected, { kind: "pieChart" });
    const result = getParagraphs(next)[0]!;
    expect(getParagraphText(result)).toBe("a\uFFFCd");
    expect(positionToParagraphOffset(result, next.selection.focus)).toBe(2);
  });

  it("refuses insertion when the document text is locked", () => {
    for (const edit of ["readOnly", "comments"] as const) {
      const state = stateWithCaret();
      const locked: EditorState = {
        ...state,
        document: {
          ...state.document,
          settings: {
            documentProtection: {
              edit,
              enforcement: true,
              sourceXml: "",
            },
          },
        },
      };
      expect(insertNativeChartAtSelection(locked)).toBe(locked);
    }
  });

  it("refuses insertion when the selection is inside a protected field", () => {
    const paragraph = {
      ...createEditorParagraphFromRuns([{ text: "" }]),
      runs: fieldRuns(),
    };
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const selected: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 1),
        focus: paragraphOffsetToPosition(paragraph, 2),
      },
    };
    expect(insertNativeChartAtSelection(selected)).toBe(selected);
  });
});
