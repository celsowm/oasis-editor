import { describe, expect, it } from "vitest";
import {
  moveDraftSeries,
  parseDelimitedGrid,
  pasteGridIntoDraft,
  transposeDraft,
} from "@/core/nativeChartDataGrid.js";
import type { NativeChartDataDraft } from "@/core/commands/nativeChartData.js";

const draft: NativeChartDataDraft = {
  kind: "barChart",
  pointCount: 2,
  series: [
    { index: 0, order: 0, name: "A", values: ["1", "2"], categories: ["x", "y"] },
    { index: 1, order: 1, name: "B", values: ["3", "4"], categories: ["x", "y"] },
  ],
};

describe("OX-021 S chart data grid", () => {
  it("parses TSV, CSV, quotes and CRLF; rejects unbalanced quotes", () => {
    expect(parseDelimitedGrid("a\tb\r\nc\td")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(parseDelimitedGrid('"a,1",b\n"q""x",2')).toEqual([
      ["a,1", "b"],
      ["q\"x", "2"],
    ]);
    expect(parseDelimitedGrid('"open')).toBeNull();
    expect(parseDelimitedGrid("")).toBeNull();
  });

  it("pastes values and grows points and series without mutating input", () => {
    const out = pasteGridIntoDraft(draft, 0, 0, [
      ["", "S1", "S2", "S3"],
      ["Q1", "5", "6", "7"],
      ["Q2", "8", "9", "10"],
      ["Q3", "1", "2", "3"],
    ]);
    expect(out?.pointCount).toBe(3);
    expect(out?.series.map((s) => s.name)).toEqual(["S1", "S2", "S3"]);
    expect(out?.series[2]?.values).toEqual(["7", "10", "3"]);
    expect(out?.series[0]?.categories).toEqual(["Q1", "Q2", "Q3"]);
    expect(draft.pointCount).toBe(2);
    expect(draft.series[0]?.name).toBe("A");
  });

  it("rejects out-of-bounds, negative and scatter pastes", () => {
    expect(pasteGridIntoDraft(draft, -1, 0, [["1"]])).toBeNull();
    expect(pasteGridIntoDraft(draft, 0, 0, [])).toBeNull();
    expect(pasteGridIntoDraft(draft, 20_000, 1, [["1"]])).toBeNull();
    expect(pasteGridIntoDraft({ ...draft, kind: "scatterChart" }, 1, 1, [["1"]])).toBeNull();
  });

  it("transposes row/column interpretation and round-trips values", () => {
    const t = transposeDraft(draft)!;
    expect(t.pointCount).toBe(2);
    expect(t.series.map((s) => s.name)).toEqual(["x", "y"]);
    expect(t.series[0]?.values).toEqual(["1", "3"]);
    expect(t.series[0]?.categories).toEqual(["A", "B"]);
    const back = transposeDraft(t)!;
    expect(back.series.map((s) => s.values)).toEqual(
      draft.series.map((s) => s.values),
    );
    expect(transposeDraft({ ...draft, kind: "scatterChart" })).toBeNull();
  });

  it("reorders series preserving identities", () => {
    const moved = moveDraftSeries(draft, 0, 1)!;
    expect(moved.series.map((s) => s.index)).toEqual([1, 0]);
    expect(moveDraftSeries(draft, 0, 5)).toBeNull();
    expect(moveDraftSeries(draft, 1, 1)).toBe(draft);
  });
});
