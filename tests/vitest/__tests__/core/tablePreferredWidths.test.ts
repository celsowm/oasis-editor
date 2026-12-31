import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  applyCellWidthPreferences,
  applyPercentageCellWidths,
} from "@/core/tablePreferredWidths.js";
import { resolvePreferredAutoFitWidths } from "@/core/tableAutoFit.js";
import { resolveTableColumnWidthsPx } from "@/ui/tableGeometry.js";

const POINT_TO_PX = 96 / 72;

function tableOf(width: number | string, layout: "autofit" | "fixed", grid: number[], rows: ReturnType<typeof createEditorTableRow>[]) {
  const table = createEditorTable(rows, grid);
  table.style = { width, layout };
  return table;
}

describe("preferred table cell widths", () => {
  it("applies percentage column shares and scales short totals to 100%", () => {
    const widths = applyPercentageCellWidths(
      [100, 100, 100],
      [
        { rowIndex: 0, visualColumnIndex: 0, colSpan: 1, width: "20%" },
        { rowIndex: 0, visualColumnIndex: 1, colSpan: 2, width: "60%" },
      ],
      300,
    );
    expect(widths).toBeDefined();
    expect(widths![0]).toBeCloseTo(75, 5);
    expect(widths![1]).toBeCloseTo(112.5, 5);
    expect(widths![2]).toBeCloseTo(112.5, 5);
  });

  it("distributes a merged percentage across columns without their own share", () => {
    const widths = applyPercentageCellWidths(
      [100, 100, 100],
      [
        { rowIndex: 0, visualColumnIndex: 0, colSpan: 1, width: "20%" },
        { rowIndex: 0, visualColumnIndex: 1, colSpan: 2, width: "60%" },
      ],
      300,
    );
    expect(widths).toEqual([75, 112.5, 112.5]);

    const split = applyPercentageCellWidths(
      [100, 100, 300],
      [
        { rowIndex: 0, visualColumnIndex: 0, colSpan: 1, width: "20%" },
        { rowIndex: 0, visualColumnIndex: 1, colSpan: 2, width: "60%" },
      ],
      500,
    );
    expect(split).toBeDefined();
    expect(split![0]).toBeCloseTo(125, 5);
    expect(split![1]).toBeCloseTo(93.75, 5);
    expect(split![2]).toBeCloseTo(281.25, 5);
  });

  it("uses consistent point-width rows instead of the saved grid", () => {
    const widths = applyCellWidthPreferences(
      [100, 100, 100],
      [
        { rowIndex: 0, visualColumnIndex: 0, colSpan: 1, width: 20 },
        { rowIndex: 0, visualColumnIndex: 1, colSpan: 1, width: 40 },
        { rowIndex: 0, visualColumnIndex: 2, colSpan: 1, width: 40 },
        { rowIndex: 1, visualColumnIndex: 0, colSpan: 1, width: 20 },
        { rowIndex: 1, visualColumnIndex: 1, colSpan: 2, width: 80 },
      ],
      100,
    );
    expect(widths.widths).toEqual([20, 40, 40]);
    expect(widths.percentageCells).toBe(false);
  });

  it("gives a merged cell deficit to its covered columns", () => {
    const widths = applyCellWidthPreferences(
      [50, 50],
      [
        { rowIndex: 0, visualColumnIndex: 0, colSpan: 1, width: 20 },
        { rowIndex: 0, visualColumnIndex: 1, colSpan: 1, width: 20 },
        { rowIndex: 1, visualColumnIndex: 0, colSpan: 2, width: 140 },
      ],
      100,
    );
    expect(widths.widths[0]).toBeCloseTo(70, 5);
    expect(widths.widths[1]).toBeCloseTo(70, 5);
  });
});

describe("preferred AutoFit geometry", () => {
  it("expands a column with an unbreakable word and shrinks its neighbour", () => {
    const long = createEditorTableCell([
      createEditorParagraph("Supercalifragilisticexpialidocious"),
    ]);
    const short = createEditorTableCell([createEditorParagraph("A")]);
    const table = tableOf(
      100,
      "autofit",
      [100, 100],
      [createEditorTableRow([long, short])],
    );
    const widths = resolveTableColumnWidthsPx(table, 800);
    const target = 100 * POINT_TO_PX;
    const total = widths.reduce((sum, width) => sum + width, 0);
    expect(total).toBeGreaterThan(target);
    expect(total).toBeLessThanOrEqual(800);
    expect(widths[0]).toBeGreaterThan(widths[1]!);
  });

  it("honors explicit cell percentages under a fixed-width AutoFit table", () => {
    const left = createEditorTableCell([createEditorParagraph("A")]);
    left.style = { width: "25%" };
    const right = createEditorTableCell([createEditorParagraph("B")]);
    right.style = { width: "75%" };
    const table = tableOf(
      200,
      "autofit",
      [100, 100],
      [createEditorTableRow([left, right])],
    );
    const widths = resolveTableColumnWidthsPx(table, 800);
    expect(widths[0]).toBeCloseTo(200 * POINT_TO_PX * 0.25, 3);
    expect(widths[1]).toBeCloseTo(200 * POINT_TO_PX * 0.75, 3);
  });

  it("keeps donor ratios above content minimums when fitting preferred widths", () => {
    const fitted = resolvePreferredAutoFitWidths(
      [
        { min: 80, max: 200 },
        { min: 10, max: 100 },
        { min: 10, max: 100 },
      ],
      [40, 80, 80],
      200,
    );
    expect(fitted[0]).toBeCloseTo(80, 5);
    expect(fitted[1]! + fitted[2]!).toBeCloseTo(120, 5);
    expect(fitted[1]).toBeCloseTo(fitted[2]!, 5);
  });
});

describe("grid omission geometry", () => {
  it("counts trailing grid columns even when every row omits them", () => {
    const row = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    row.style = { gridAfter: 1 };
    const table = tableOf(
      "auto",
      "autofit",
      [100, 100, 100],
      [row],
    );
    const widths = resolveTableColumnWidthsPx(table, 600);
    expect(widths).toHaveLength(3);
  });

  it("gives w:gridBefore columns at least w:wBefore in AutoFit geometry", () => {
    const full = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
    ]);
    const shifted = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("C")]),
      createEditorTableCell([createEditorParagraph("D")]),
    ]);
    shifted.style = { gridBefore: 1, widthBefore: 150 };
    const table = tableOf(
      "auto",
      "autofit",
      [100, 100, 100],
      [full, shifted],
    );
    const widths = resolveTableColumnWidthsPx(table, 600);
    expect(widths[0]).toBeGreaterThanOrEqual(150 * POINT_TO_PX - 0.01);
  });

  it("gives w:gridAfter columns at least w:wAfter in AutoFit geometry", () => {
    const full = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
      createEditorTableCell([createEditorParagraph("C")]),
    ]);
    const short = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("D")]),
      createEditorTableCell([createEditorParagraph("E")]),
    ]);
    short.style = { gridAfter: 1, widthAfter: 80 };
    const table = tableOf(
      "auto",
      "autofit",
      [100, 100, 100],
      [full, short],
    );
    const widths = resolveTableColumnWidthsPx(table, 600);
    expect(widths[2]).toBeGreaterThanOrEqual(80 * POINT_TO_PX - 0.01);
  });
});
