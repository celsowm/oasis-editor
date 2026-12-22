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
  canResizeSelectedNativeChart,
  getResizableNativeChart,
  resizeSelectedNativeChart,
  resizeSelectedNativeChartTo,
} from "@/core/commands/nativeChartResize.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";

const frame = { center: { x: 240, y: 144 }, width: 600, height: 320, rotationDeg: 0 };

function authoredSelectedState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([{ text: "Before" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  const inserted = insertNativeChartAtSelection(
    {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 6),
        focus: paragraphOffsetToPosition(paragraph, 6),
      },
    },
    { kind: "barChart" },
  );
  const p = getParagraphs(inserted)[0]!;
  const offset = p.runs
    .slice(0, p.runs.findIndex((run) => run.kind === "nativeChart"))
    .reduce((n, run) => n + run.text.length, 0);
  return {
    ...inserted,
    selection: {
      anchor: paragraphOffsetToPosition(p, offset),
      focus: paragraphOffsetToPosition(p, offset + 1),
    },
  };
}

describe("OX-021 P authored chart resize core", () => {
  it("selects and resizes an authored chart immutably without a source intent", () => {
    const state = authoredSelectedState();
    const selected = getResizableNativeChart(state);
    expect(selected?.run.kind).toBe("nativeChart");
    if (!selected || selected.run.kind !== "nativeChart") throw new Error("missing");
    const beforeModel = selected.run.nativeChart.model;
    const beforeWidth = selected.run.nativeChart.width;
    const next = resizeSelectedNativeChart(state, frame);
    expect(next).not.toBe(state);
    const run = getParagraphs(next)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw new Error("missing");
    expect(run.nativeChart.width).toBe(600);
    expect(run.nativeChart.height).toBe(320);
    expect(run.nativeChart.model).toBe(beforeModel);
    expect(next.document.nativeChartResizeIntent).toBeUndefined();
    expect(selected.run.nativeChart.width).toBe(beforeWidth);
    // Selection remains on the replacement character.
    expect(next.selection).toEqual(state.selection);
    // Same dimensions are a no-op.
    expect(resizeSelectedNativeChart(next, frame)).toBe(next);
    // Invalid frames are rejected.
    expect(resizeSelectedNativeChart(state, { ...frame, width: 0 })).toBe(state);
    expect(resizeSelectedNativeChart(state, { ...frame, height: Infinity })).toBe(state);
    expect(resizeSelectedNativeChart(state, { ...frame, rotationDeg: 90 })).toBe(state);
  });

  it("uses the shared bounds path for the numeric command", () => {
    const state = authoredSelectedState();
    expect(canResizeSelectedNativeChart(state, 500, 300)).toBe(true);
    expect(canResizeSelectedNativeChart(state, 0, 300)).toBe(false);
    const next = resizeSelectedNativeChartTo(state, { width: 512 });
    const run = getParagraphs(next)[0]!.runs.find((r) => r.kind === "nativeChart");
    if (!run || run.kind !== "nativeChart") throw new Error("missing");
    expect(run.nativeChart.width).toBe(512);
    expect(run.nativeChart.height).toBe(288);
    expect(resizeSelectedNativeChartTo(next, { width: 512 })).toBe(next);
    expect(resizeSelectedNativeChartTo(state, { width: 5000 })).toBe(state);
  });

  it("gates locked, tracked and wrapped chart runs", () => {
    const state = authoredSelectedState();
    expect(
      getResizableNativeChart({ ...state, trackChangesEnabled: true }),
    ).toBeNull();
    expect(
      getResizableNativeChart({
        ...state,
        document: {
          ...state.document,
          settings: {
            ...state.document.settings,
            documentProtection: { enforcement: true, sourceXml: "" },
          },
        },
      }),
    ).toBeNull();
    const paragraph = getParagraphs(state)[0]!;
    const index = paragraph.runs.findIndex((run) => run.kind === "nativeChart");
    const wrapped = {
      ...paragraph,
      runs: paragraph.runs.map((run, i) =>
        i === index ? { ...run, sdtWrappers: [{ tag: "w:sdt" }] } : run,
      ),
    };
    const wrappedState = {
      ...state,
      document: { ...state.document, sections: [{ ...state.document.sections![0]!, blocks: [wrapped] }] },
    } as unknown as EditorState;
    expect(getResizableNativeChart(wrappedState)).toBeNull();
    expect(resizeSelectedNativeChart(wrappedState, frame)).toBe(wrappedState);
  });
});
