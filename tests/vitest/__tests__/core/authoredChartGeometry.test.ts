import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
import { collectInlineChartPlacements } from "@/ui/canvas/canvasChartPlacements.js";
import { fitImagesToCellWidth } from "@/ui/canvas/table/tableCellGeometry.js";
import { expandLinkRangeInParagraph } from "@/core/document/paragraphRunQuery.js";

describe("OX-021 F authored chart placement geometry", () => {
  it("collects an authored inline chart in a table cell with its cell key", () => {
    const chart = createDefaultNativeChartData({
      kind: "barChart",
      width: 120,
      height: 100,
    });
    const placements = collectInlineChartPlacements({
      source: undefined,
      lines: [
        {
          top: 10,
          height: 150,
          slots: [{ offset: 2, left: 5 }],
          fragments: [
            {
              startOffset: 2,
              endOffset: 3,
              nativeChart: chart,
            },
          ],
        },
      ],
      paragraphId: "p",
      pageIndex: 1,
      columnIndex: 0,
      tableCellKey: "t:0:1",
      zone: "main",
      originLeft: 100,
      originTop: 50,
    });
    expect(placements).toHaveLength(1);
    expect(placements[0]).toMatchObject({
      kind: "chart",
      floating: false,
      paragraphId: "p",
      startOffset: 2,
      endOffset: 3,
      tableCellKey: "t:0:1",
      left: 105,
      top: 110,
      width: 120,
      height: 100,
    });
  });

  it("keeps non-main zones and malformed authored occurrences out of the scene", () => {
    const chart = createDefaultNativeChartData({ width: 120, height: 100 });
    const common = {
      source: undefined,
      lines: [
        {
          top: 0,
          height: 150,
          slots: [{ offset: 0, left: 0 }],
          fragments: [{ startOffset: 0, endOffset: 1, nativeChart: chart }],
        },
      ],
      paragraphId: "p",
      pageIndex: 0,
      zone: "main",
      originLeft: 0,
      originTop: 0,
    };
    expect(collectInlineChartPlacements({ ...common, zone: "header" })).toEqual(
      [],
    );
    expect(
      collectInlineChartPlacements({
        ...common,
        lines: [
          {
            top: 0,
            height: 150,
            slots: [],
            fragments: [{ startOffset: 0, endOffset: 1, nativeChart: chart }],
          },
        ],
      }),
    ).toEqual([]);
  });

  it("scales authored chart runs down to a narrow cell width", () => {
    const chart = createDefaultNativeChartData({
      kind: "lineChart",
      width: 400,
      height: 200,
    });
    const paragraph = createEditorParagraphFromRuns([
      { text: "\uFFFC", nativeChart: chart },
    ]);
    const fitted = fitImagesToCellWidth(paragraph, 200);
    const run = fitted.runs[0]!;
    expect(run.kind).toBe("nativeChart");
    if (run.kind !== "nativeChart") throw new Error("Expected chart run");
    expect(run.nativeChart.width).toBe(200);
    expect(run.nativeChart.height).toBe(100);
    // The source paragraph keeps its authored extent.
    const sourceRun = paragraph.runs[0]!;
    if (sourceRun.kind !== "nativeChart") throw new Error("Expected chart run");
    expect(sourceRun.nativeChart.width).toBe(400);
  });

  it("does not expand a link range across an authored chart run", () => {
    const chart = createDefaultNativeChartData({
      kind: "barChart",
      width: 120,
      height: 100,
    });
    const paragraph = createEditorParagraphFromRuns([
      { text: "a", styles: { link: "https://example.com" } },
      { text: "\uFFFC", nativeChart: chart },
      { text: "b", styles: { link: "https://example.com" } },
    ]);
    const range = expandLinkRangeInParagraph(paragraph, 0);
    expect(range).toEqual({
      href: "https://example.com",
      startOffset: 0,
      endOffset: 1,
    });
    expect(expandLinkRangeInParagraph(paragraph, 2)).toBeNull();
    // Document creation stays smoke-checked here; no package state is needed.
    expect(createEditorDocument([paragraph]).sections).toBeDefined();
  });
});
