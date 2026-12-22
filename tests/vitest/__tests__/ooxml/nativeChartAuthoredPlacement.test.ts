import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import { patchSelectedFloatingRunLayout } from "@/core/commands/floatingObjectRun.js";
import {
  getMovableAuthoredFloatingChartState,
  moveSelectedAuthoredFloatingNativeChart,
  readAuthoredFloatingChartOffsets,
} from "@/core/commands/nativeChartPlacement.js";
import { normalizeAuthoredChartFloating } from "@/core/nativeChartFloating.js";
import { projectAuthoredFloatingNativeChart } from "@/layoutProjection/floatingNativeCharts.js";
import { EMU_PER_PX } from "@/core/units.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorImageFloatingLayout,
  type EditorState,
} from "@/core/model.js";

function selectedChartState(): EditorState {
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

function floatSelected(
  state: EditorState,
  floating: Partial<EditorImageFloatingLayout>,
): EditorState {
  return patchSelectedFloatingRunLayout(state, () => ({
    type: "floating",
    wrap: "square",
    positionH: { relativeFrom: "column", offset: 0 },
    positionV: { relativeFrom: "paragraph", offset: 0 },
    ...floating,
  }));
}

function chartRun(state: EditorState) {
  const run = getParagraphs(state)[0]!.runs.find((r) => r.kind === "nativeChart");
  if (!run || run.kind !== "nativeChart") throw new Error("missing chart");
  return run;
}

describe("OX-021 Q authored chart placement core", () => {
  it("normalizes floating layouts to the safe rectangular subset", () => {
    expect(normalizeAuthoredChartFloating(undefined)).toBeUndefined();
    const tight = normalizeAuthoredChartFloating({
      type: "floating",
      wrap: "tight",
      distT: -5,
      distL: Number.NaN,
      positionH: { relativeFrom: "bogus", offset: 10 },
      positionV: { relativeFrom: "page", align: "center" },
    } as EditorImageFloatingLayout);
    expect(tight?.wrap).toBe("square");
    expect(tight?.distT).toBe(0);
    expect(tight?.distL).toBe(0);
    expect(tight?.positionH).toEqual({ relativeFrom: "column", offset: 10 });
    expect(tight?.positionV).toEqual({ relativeFrom: "page", align: "center" });
    const behind = normalizeAuthoredChartFloating({
      type: "floating",
      behindDoc: true,
      wrap: "square",
    });
    expect(behind?.wrap).toBe("none");
    expect(behind?.behindDoc).toBe(true);
  });

  it("keeps inline charts inline and moves floating charts immutably", () => {
    const inline = selectedChartState();
    expect(chartRun(inline).nativeChart.floating).toBeUndefined();
    expect(getMovableAuthoredFloatingChartState(inline)).toBe(false);
    expect(moveSelectedAuthoredFloatingNativeChart(inline, 10, 10)).toBe(inline);

    const floating = floatSelected(inline, {});
    expect(chartRun(floating).nativeChart.floating?.type).toBe("floating");
    expect(getMovableAuthoredFloatingChartState(floating)).toBe(true);

    const moved = moveSelectedAuthoredFloatingNativeChart(floating, 40, 24);
    expect(moved).not.toBe(floating);
    expect(readAuthoredFloatingChartOffsets(moved)).toEqual({ x: 40, y: 24 });
    expect(chartRun(moved).nativeChart.floating?.positionH?.offset).toBe(
      40 * EMU_PER_PX,
    );
    // The original state is not mutated, selection is preserved, same offsets no-op.
    expect(readAuthoredFloatingChartOffsets(floating)).toEqual({ x: 0, y: 0 });
    expect(moved.selection).toEqual(floating.selection);
    expect(moveSelectedAuthoredFloatingNativeChart(moved, 40, 24)).toBe(moved);
    // Non-finite targets are rejected.
    expect(
      moveSelectedAuthoredFloatingNativeChart(moved, Number.NaN, 1),
    ).toBe(moved);
  });

  it("rejects movement for locked charts and under track changes", () => {
    const locked = floatSelected(selectedChartState(), { locked: true });
    expect(getMovableAuthoredFloatingChartState(locked)).toBe(false);
    expect(moveSelectedAuthoredFloatingNativeChart(locked, 5, 5)).toBe(locked);

    const tracked = {
      ...floatSelected(selectedChartState(), {}),
      trackChangesEnabled: true,
    };
    expect(getMovableAuthoredFloatingChartState(tracked)).toBe(false);
  });

  it("clears alignment when an explicit numeric move is applied", () => {
    const aligned = floatSelected(selectedChartState(), {
      positionH: { relativeFrom: "page", align: "right" },
    });
    const moved = moveSelectedAuthoredFloatingNativeChart(aligned, 12, 8);
    expect(chartRun(moved).nativeChart.floating?.positionH).toEqual({
      relativeFrom: "page",
      offset: 12 * EMU_PER_PX,
    });
  });

  it("projects authored floats into the shared anchor model", () => {
    const state = floatSelected(selectedChartState(), {
      wrap: "topAndBottom",
      positionH: { relativeFrom: "margin", offset: 20 * EMU_PER_PX },
      positionV: { relativeFrom: "page", align: "bottom" },
      distT: 8 * EMU_PER_PX,
    });
    const run = chartRun(state);
    const projected = projectAuthoredFloatingNativeChart(
      run.id,
      run.nativeChart,
      1,
    );
    expect(projected?.placement.wrap).toBe("topAndBottom");
    expect(projected?.placement.horizontal).toBe("margin");
    expect(projected?.placement.vertical).toBe("page");
    expect(projected?.placement.x).toBe(20);
    expect(projected?.placement.alignV).toBe("bottom");
    expect(projected?.placement.distances.top).toBe(8);

    // Inline and invalid-size charts do not project.
    expect(
      projectAuthoredFloatingNativeChart(
        run.id,
        { ...run.nativeChart, floating: undefined },
        1,
      ),
    ).toBeUndefined();
    expect(
      projectAuthoredFloatingNativeChart(
        run.id,
        { ...run.nativeChart, width: 0 },
        1,
      ),
    ).toBeUndefined();
  });
});

describe("OX-021 Q authored floating chart DOCX round trip", () => {
  it("exports wp:anchor and reimports the chart as an anchored object", async () => {
    const JSZip = (await import("jszip")).default;
    const { exportEditorDocumentToDocx } = await import(
      "@/export/docx/exportEditorDocumentToDocx.js"
    );
    const { importDocxToEditorDocument } = await import(
      "@/import/docx/importDocxToEditorDocument.js"
    );
    const state = moveSelectedAuthoredFloatingNativeChart(
      floatSelected(selectedChartState(), {
        wrap: "topAndBottom",
        distT: 4 * EMU_PER_PX,
      }),
      30,
      16,
    );
    const buffer = await exportEditorDocumentToDocx(state.document);
    const zip = await JSZip.loadAsync(buffer);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wp:anchor");
    expect(xml).not.toContain("<wp:inline");
    expect(xml).toContain("<wp:wrapTopAndBottom");
    expect(xml).toContain(`<wp:posOffset>${30 * EMU_PER_PX}</wp:posOffset>`);
    expect(xml).toContain(`<wp:posOffset>${16 * EMU_PER_PX}</wp:posOffset>`);

    const reopened = createEditorStateFromDocument(
      await importDocxToEditorDocument(buffer),
    );
    const run = getParagraphs(reopened)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "chart");
    expect(run?.kind === "opaque" && run.opaque.placement).toBe("anchor");
  });

  it("keeps inline charts as wp:inline", async () => {
    const JSZip = (await import("jszip")).default;
    const { exportEditorDocumentToDocx } = await import(
      "@/export/docx/exportEditorDocumentToDocx.js"
    );
    const buffer = await exportEditorDocumentToDocx(
      selectedChartState().document,
    );
    const zip = await JSZip.loadAsync(buffer);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wp:inline");
    expect(xml).not.toContain("<wp:anchor");
  });
});
