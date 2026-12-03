import { describe, expect, it } from "vitest";
import {
  distributeAutoFitWidths,
  scaleWidthsToAvailable,
} from "@/core/tableAutoFit.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  setActiveTableAutoFit,
  type TableAutoFitMeasurer,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  getParagraphText,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";

const sum = (values: readonly number[]): number =>
  values.reduce((a, b) => a + b, 0);

describe("distributeAutoFitWidths", () => {
  it("uses natural widths when everything fits on one line", () => {
    expect(
      distributeAutoFitWidths(
        [
          { min: 10, max: 20 },
          { min: 10, max: 30 },
        ],
        100,
      ),
    ).toEqual([20, 30]);
  });

  it("does not let one wide column starve the others while it fits", () => {
    const widths = distributeAutoFitWidths(
      [
        { min: 20, max: 20 },
        { min: 20, max: 300 },
        { min: 20, max: 20 },
      ],
      500,
    );
    expect(widths).toEqual([20, 300, 20]);
  });

  it("shares space after the minimums by growth when content overflows", () => {
    const widths = distributeAutoFitWidths(
      [
        { min: 20, max: 20 },
        { min: 20, max: 520 },
        { min: 40, max: 140 },
      ],
      300,
    );
    expect(sum(widths)).toBeCloseTo(300, 6);
    expect(widths[0]).toBe(20);
    widths.forEach((width, i) =>
      expect(width).toBeGreaterThanOrEqual([20, 20, 40][i]!),
    );
    // The wide column grows five times as much as the narrow-growth one.
    expect(widths[1]! - 20).toBeCloseTo((widths[2]! - 40) * 5, 6);
  });

  it("lets unbreakable content exceed the available width", () => {
    expect(
      distributeAutoFitWidths(
        [
          { min: 400, max: 400 },
          { min: 400, max: 400 },
        ],
        500,
      ),
    ).toEqual([400, 400]);
  });

  it("floors empty columns and is idempotent", () => {
    const columns = [
      { min: 0, max: 0 },
      { min: Number.NaN, max: 50 },
    ];
    const once = distributeAutoFitWidths(columns, 200, 23);
    expect(once).toEqual([23, 50]);
    const again = distributeAutoFitWidths(
      once.map((w) => ({ min: w, max: w })),
      200,
      23,
    );
    expect(again).toEqual(once);
  });
});

describe("scaleWidthsToAvailable", () => {
  it("scales proportionally to the available width", () => {
    const widths = scaleWidthsToAvailable([100, 300], 200);
    expect(widths).toEqual([50, 150]);
  });
});

function tableFixture() {
  const cell = (text: string) =>
    createEditorTableCell([createEditorParagraph(text)]);
  const table = createEditorTable(
    [
      createEditorTableRow([cell("a"), cell("bbbbbbbbbb"), cell("c")]),
      createEditorTableRow([cell("dd"), cell("e"), cell("f")]),
    ],
    [100, 100, 100],
  );
  const initial = createEditorStateFromDocument(createEditorDocument([table]));
  const first = table.rows[0]!.cells[0]!.blocks[0]!.id;
  return {
    ...initial,
    selection: {
      anchor: { paragraphId: first, runId: "", offset: 0 },
      focus: { paragraphId: first, runId: "", offset: 0 },
    },
  } as EditorState;
}

const measurer = (available: number): TableAutoFitMeasurer => ({
  availableWidthPt: available,
  measureCell: (cell) => {
    const text = getParagraphText(cell.blocks[0] as never);
    return { min: 10 + text.length, max: 10 + text.length * 5 };
  },
});

function tableOf(state: EditorState): EditorTableNode {
  return getDocumentSectionsCanonical(state.document)[0]!
    .blocks[0] as EditorTableNode;
}

describe("setActiveTableAutoFit with a measurer", () => {
  it("writes content widths into the grid and clears the explicit width", () => {
    const next = setActiveTableAutoFit(
      tableFixture(),
      "contents",
      measurer(500),
    );
    const table = tableOf(next);
    expect(table.style?.layout).toBe("autofit");
    expect(table.style?.width).toBeUndefined();
    // col1: max(10+5,10+10)=20 -> "dd" is the widest; col2 "bbbbbbbbbb"; col3 "c"/"f"
    expect(table.gridCols).toEqual([20, 60, 15]);
  });

  it("is idempotent", () => {
    const once = setActiveTableAutoFit(
      tableFixture(),
      "contents",
      measurer(500),
    );
    const twice = setActiveTableAutoFit(once, "contents", measurer(500));
    expect(tableOf(twice).gridCols).toEqual(tableOf(once).gridCols);
  });

  it("window mode scales the grid to the available width", () => {
    const next = setActiveTableAutoFit(tableFixture(), "window", measurer(600));
    expect(tableOf(next).gridCols).toEqual([200, 200, 200]);
  });

  it("fixed mode and measurer-less calls leave the grid alone", () => {
    expect(
      tableOf(setActiveTableAutoFit(tableFixture(), "fixed", measurer(500)))
        .gridCols,
    ).toEqual([100, 100, 100]);
    expect(
      tableOf(setActiveTableAutoFit(tableFixture(), "contents")).gridCols,
    ).toEqual([100, 100, 100]);
  });
});
