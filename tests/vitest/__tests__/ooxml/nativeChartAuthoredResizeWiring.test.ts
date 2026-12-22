import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import { resizeSelectedNativeChart } from "@/core/commands/nativeChartResize.js";
import { createNativeChartResizeAdapter } from "@/app/controllers/nativeChartResizeAdapter.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { getParagraphs, paragraphOffsetToPosition, type EditorState } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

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

describe("OX-021 P authored chart resize adapter", () => {
  it("qualifies preview and commits through the shared adapter contract", () => {
    const state = authoredSelectedState();
    const adapter = createNativeChartResizeAdapter(() => 800);
    const history = cloneEditorState(state);
    expect(adapter.getSelected(state)).toEqual({ width: 480, height: 288 });
    expect(adapter.canPreviewResize?.(state, 600, 320)).toBe(true);
    expect(adapter.canPreviewResize?.(state, 0, 320)).toBe(false);
    expect(adapter.applyResize(state, 480, 288, "se", undefined, { width: 0, height: 0 })).toBe(state);
    const next = adapter.applyResize(state, 600, 320, "se", undefined, { width: 120, height: 32 });
    expect(adapter.getSelected(next)).toEqual({ width: 600, height: 320 });
    expect(adapter.getSelected(history)).toEqual({ width: 480, height: 288 });
    expect(next.document.nativeChartResizeIntent).toBeUndefined();
    const collapsed = { ...state, selection: { anchor: state.selection.anchor, focus: state.selection.anchor } };
    expect(adapter.getSelected(collapsed)).toBeNull();
    expect(adapter.applyResize(collapsed, 600, 320, "se", undefined, { width: 120, height: 32 })).toBe(collapsed);
  });

  it("persists authored resize dimensions through DOCX export and reimport", async () => {
    const state = authoredSelectedState();
    const resized = resizeSelectedNativeChart(state, frame);
    const buffer = await exportEditorDocumentToDocx(resized.document);
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file("word/document.xml")?.async("string");
    expect(xml).toContain('cx="5715000"');
    expect(xml).toContain('cy="3048000"');
    const reopened = createEditorStateFromDocument(
      await importDocxToEditorDocument(buffer),
    );
    const run = getParagraphs(reopened)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "chart");
    expect(run?.kind === "opaque" && run.opaque.width).toBe(600);
    expect(run?.kind === "opaque" && run.opaque.height).toBe(320);
    // Chart dependencies and data survive the authored round trip.
    expect(await zip.file("word/charts/chart1.xml")?.async("string")).toContain("<c:numLit>");
  });
});
