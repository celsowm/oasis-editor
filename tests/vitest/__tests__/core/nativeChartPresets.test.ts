import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import { applySelectedNativeChartPreset } from "@/core/commands/nativeChartData.js";
import {
  applyNativeChartPreset,
  listNativeChartStylePresets,
  NATIVE_CHART_PALETTES,
  NATIVE_CHART_QUICK_LAYOUTS,
  NATIVE_CHART_STYLE_PRESETS,
} from "@/core/nativeChartPresets.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";

function selectedChart(kind = "barChart"): EditorState {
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
    { kind },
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

function model(state: EditorState) {
  const run = getParagraphs(state)[0]!.runs.find((r) => r.kind === "nativeChart");
  if (!run || run.kind !== "nativeChart") throw new Error("missing");
  return run.nativeChart.model;
}

describe("OX-021 R chart design presets", () => {
  it("has unique stable ids in every registry", () => {
    for (const reg of [
      NATIVE_CHART_PALETTES,
      NATIVE_CHART_STYLE_PRESETS,
      NATIVE_CHART_QUICK_LAYOUTS,
    ]) {
      expect(new Set(reg.map((p) => p.id)).size).toBe(reg.length);
      for (const p of reg) expect(p.labelKey).toMatch(/^chart\./);
    }
  });

  it("filters presets by chart family", () => {
    expect(listNativeChartStylePresets("barChart").map((p) => p.id)).toContain(
      "style-3",
    );
    expect(
      listNativeChartStylePresets("pieChart").map((p) => p.id),
    ).not.toContain("style-3");
  });

  it("applies a palette as one atomic change and keeps direct series colours", () => {
    const state = selectedChart();
    const next = applySelectedNativeChartPreset(state, {
      type: "palette",
      id: "warm",
    });
    expect(next).not.toBe(state);
    expect(model(next).style?.useThemeColors).toBe(false);
    expect(model(next).style?.seriesColors?.[0]).toBe("#C00000");
    expect(model(next).series).toEqual(model(state).series);
    // Same preset again is a no-op; the original state is untouched.
    expect(
      applySelectedNativeChartPreset(next, { type: "palette", id: "warm" }),
    ).toBe(next);
    expect(model(state).style?.seriesColors).toBeUndefined();
    const themed = applySelectedNativeChartPreset(next, {
      type: "palette",
      id: "theme-accents",
    });
    expect(model(themed).style?.useThemeColors).toBe(true);
    expect(model(themed).style?.seriesColors).toBeUndefined();
  });

  it("applies quick layouts to title, legend, gridlines and labels", () => {
    const state = selectedChart();
    const next = applySelectedNativeChartPreset(state, {
      type: "layout",
      id: "layout-3",
    });
    expect(model(next).style?.legend).toEqual({ visible: false });
    expect(model(next).legendPosition).toBeUndefined();
    expect(model(next).title).toBe(model(state).title);
    expect(model(next).dataLabels?.showValue).toBe(true);
    const back = applySelectedNativeChartPreset(next, {
      type: "layout",
      id: "layout-1",
    });
    expect(model(back).dataLabels).toBeUndefined();
    expect(model(back).legendPosition).toBe("b");
    const noTitle = applySelectedNativeChartPreset(back, {
      type: "layout",
      id: "layout-4",
    });
    expect(model(noTitle).title).toBeUndefined();
    expect(model(noTitle).legendPosition).toBe("r");
  });

  it("rejects unknown ids, inapplicable families and ineligible selections", () => {
    const state = selectedChart();
    expect(
      applySelectedNativeChartPreset(state, { type: "style", id: "nope" }),
    ).toBe(state);
    const pie = selectedChart("pieChart");
    expect(
      applyNativeChartPreset(model(pie), { type: "style", id: "style-3" }),
    ).toBeNull();
    const collapsed = {
      ...state,
      selection: { anchor: state.selection.anchor, focus: state.selection.anchor },
    };
    expect(
      applySelectedNativeChartPreset(collapsed, { type: "palette", id: "cool" }),
    ).toBe(collapsed);
  });
});

describe("OX-021 U direct series colour", () => {
  it("applies atomically, wins over presets and rejects invalid input", async () => {
    const { updateSelectedNativeChartProperties } = await import(
      "@/core/commands/nativeChartData.js"
    );
    const { resolveChartStyle } = await import(
      "@/ooxml/word/nativeChartPreviewStyle.js"
    );
    const state = selectedChart();
    for (const bad of ["red", "#12345", "#GGGGGG"]) {
      expect(
        updateSelectedNativeChartProperties(state, {
          seriesColor: { series: 0, color: bad },
        }),
      ).toBe(state);
    }
    expect(
      updateSelectedNativeChartProperties(state, {
        seriesColor: { series: 42, color: "#112233" },
      }),
    ).toBe(state);
    const on = updateSelectedNativeChartProperties(state, {
      seriesColor: { series: 0, color: "#c00000" },
    });
    expect(on).not.toBe(state);
    expect(model(on).series[0]?.seriesColor).toBe("#C00000");
    expect(
      updateSelectedNativeChartProperties(on, {
        seriesColor: { series: 0, color: "#C00000" },
      }),
    ).toBe(on);
    // A later palette keeps the direct colour on series 0.
    const palette = applySelectedNativeChartPreset(on, {
      type: "palette",
      id: "cool",
    });
    expect(model(palette).series[0]?.seriesColor).toBe("#C00000");
    const style = resolveChartStyle(undefined, model(palette));
    expect(style.seriesColors[0]).toBe("#C00000");
    expect(style.seriesColors[1]).toBe("#2E75B6");
    const off = updateSelectedNativeChartProperties(on, {
      seriesColor: { series: 0, color: null },
    });
    expect(model(off).series[0]?.seriesColor).toBeUndefined();
  });
});
