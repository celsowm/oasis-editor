import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  getDocumentSectionsCanonical,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import {
  applyColumnResize,
  applyRowResize,
} from "@/app/controllers/tableResize/tableResizeApply.js";
import {
  MIN_TABLE_SIZE_PT,
  ptToPx,
} from "@/app/controllers/tableResize/tableResizeUnits.js";
import type { TableResizeState } from "@/app/controllers/tableResize/tableResizeTypes.js";

function fixture(): { state: EditorState; tableId: string } {
  const row = (): ReturnType<typeof createEditorTableRow> =>
    createEditorTableRow(
      [0, 1, 2].map(() => createEditorTableCell([createEditorParagraph("x")])),
    );
  const table = createEditorTable([row(), row()], [100, 100, 100]);
  return {
    state: createEditorStateFromDocument(createEditorDocument([table])),
    tableId: table.id,
  };
}

const gridOf = (state: EditorState): number[] =>
  (
    getDocumentSectionsCanonical(state.document)[0]!
      .blocks[0] as EditorTableNode
  ).gridCols ?? [];

function columnResize(
  tableId: string,
  index: number,
  extra: Partial<TableResizeState> = {},
): TableResizeState {
  return {
    type: "column",
    tableId,
    index,
    initialPos: 0,
    currentPos: 0,
    columnWidthsPt: { 0: 100, 1: 100, 2: 100 },
    maxColumnIndex: 2,
    guideBounds: { left: 0, top: 0, width: 0, height: 0 },
    ...extra,
  };
}

describe("column resize drag", () => {
  it("trades width with the next column and keeps the table width", () => {
    const { state, tableId } = fixture();
    const next = applyColumnResize(state, columnResize(tableId, 0), 40); // +30pt
    const grid = gridOf(next);
    expect(grid[0]).toBeCloseTo(130);
    expect(grid[1]).toBeCloseTo(70);
    expect(grid[2]).toBeCloseTo(100);
    expect(grid.reduce((a, b) => a + b, 0)).toBeCloseTo(300);
  });

  it("never shrinks the neighbour below the minimum", () => {
    const { state, tableId } = fixture();
    const grid = gridOf(
      applyColumnResize(state, columnResize(tableId, 0), 1000),
    );
    expect(grid[1]).toBeCloseTo(MIN_TABLE_SIZE_PT);
    expect(grid[0]).toBeCloseTo(190);
    expect(grid.reduce((a, b) => a + b, 0)).toBeCloseTo(300);
  });

  it("never shrinks the dragged column below the minimum", () => {
    const { state, tableId } = fixture();
    const grid = gridOf(
      applyColumnResize(state, columnResize(tableId, 1), -1000),
    );
    expect(grid[1]).toBeCloseTo(MIN_TABLE_SIZE_PT);
  });

  it("grows the table when the last column is dragged", () => {
    const { state, tableId } = fixture();
    const grid = gridOf(applyColumnResize(state, columnResize(tableId, 2), 40));
    expect(grid[2]).toBeCloseTo(130);
    expect(grid.reduce((a, b) => a + b, 0)).toBeCloseTo(330);
  });

  it("moves the left edge by growing the first column and the indent", () => {
    const { state, tableId } = fixture();
    const next = applyColumnResize(
      state,
      columnResize(tableId, 0, {
        resizeFromLeftEdge: true,
        initialTableIndentLeftPt: 30,
      }),
      -40,
    );
    expect(gridOf(next)[0]).toBeCloseTo(130);
    const table = getDocumentSectionsCanonical(next.document)[0]!
      .blocks[0] as EditorTableNode;
    expect(String(table.style?.indentLeft)).not.toBe("30pt");
  });

  it("ignores row-typed state", () => {
    const { state, tableId } = fixture();
    const rowState = { ...columnResize(tableId, 0), type: "row" as const };
    expect(applyColumnResize(state, rowState, 40)).toBe(state);
  });
});

describe("row resize drag", () => {
  const rowResize = (
    tableId: string,
    extra: Partial<TableResizeState> = {},
  ): TableResizeState => ({
    type: "row",
    tableId,
    index: 0,
    initialPos: 0,
    currentPos: 0,
    initialRowHeightPx: 40,
    guideBounds: { left: 0, top: 0, width: 0, height: 0 },
    ...extra,
  });

  const heightOf = (state: EditorState): unknown =>
    (
      getDocumentSectionsCanonical(state.document)[0]!
        .blocks[0] as EditorTableNode
    ).rows[0]!.style?.height;

  it("sets the row height from the dragged distance", () => {
    const { state, tableId } = fixture();
    const next = applyRowResize(state, rowResize(tableId), 20);
    expect(parseFloat(String(heightOf(next)))).toBeCloseTo(45, 0); // 60px
  });

  it("clamps to the content minimum", () => {
    const { state, tableId } = fixture();
    const next = applyRowResize(
      state,
      rowResize(tableId, { minRowHeightPx: 50 }),
      -1000,
    );
    expect(parseFloat(String(heightOf(next)))).toBeCloseTo((50 * 72) / 96, 0);
    expect(ptToPx(MIN_TABLE_SIZE_PT)).toBeLessThan(50);
  });
});
