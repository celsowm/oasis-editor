import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { resolveEraserPair, selectEraserPair } from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";

function operations() {
  return createEditorTableOperations({
    applyTransactionalState: (): void => undefined,
    applySelectionToStatePreservingStructure: (current, selection) => ({
      ...current,
      selection,
    }),
    focusInput: (): void => undefined,
  });
}

function fixture(): { state: EditorState; table: EditorTableNode } {
  const cell = (text: string) =>
    createEditorTableCell([createEditorParagraph(text)]);
  const table = createEditorTable([
    createEditorTableRow([cell("a"), cell("b"), cell("c")]),
    createEditorTableRow([cell("d"), cell("e"), cell("f")]),
  ]);
  const state = createEditorStateFromDocument(createEditorDocument([table]));
  return { state, table };
}

const tableOf = (state: EditorState): EditorTableNode =>
  getDocumentSectionsCanonical(state.document)[0]!.blocks[0] as EditorTableNode;

describe("table eraser", () => {
  it("resolves the neighbour across each internal border", () => {
    const { table } = fixture();
    const center = { rowIndex: 0, cellIndex: 1 };
    expect(resolveEraserPair(table, center, "right")).toEqual({
      first: center,
      second: { rowIndex: 0, cellIndex: 2 },
    });
    expect(resolveEraserPair(table, center, "left")).toEqual({
      first: { rowIndex: 0, cellIndex: 0 },
      second: center,
    });
    expect(resolveEraserPair(table, center, "bottom")).toEqual({
      first: center,
      second: { rowIndex: 1, cellIndex: 1 },
    });
    expect(
      resolveEraserPair(table, { rowIndex: 1, cellIndex: 1 }, "top"),
    ).toEqual({ first: center, second: { rowIndex: 1, cellIndex: 1 } });
  });

  it("ignores the outer border and unknown cells", () => {
    const { table } = fixture();
    expect(
      resolveEraserPair(table, { rowIndex: 0, cellIndex: 0 }, "left"),
    ).toBeNull();
    expect(
      resolveEraserPair(table, { rowIndex: 0, cellIndex: 0 }, "top"),
    ).toBeNull();
    expect(
      resolveEraserPair(table, { rowIndex: 1, cellIndex: 2 }, "right"),
    ).toBeNull();
    expect(
      resolveEraserPair(table, { rowIndex: 1, cellIndex: 2 }, "bottom"),
    ).toBeNull();
    expect(
      resolveEraserPair(table, { rowIndex: 9, cellIndex: 9 }, "right"),
    ).toBeNull();
  });

  it("merges two horizontal neighbours through the regular merge", () => {
    const { state, table } = fixture();
    const pair = resolveEraserPair(
      table,
      { rowIndex: 0, cellIndex: 0 },
      "right",
    )!;
    const merged = operations().mergeSelectedTable(
      selectEraserPair(state, table, pair),
    );
    const row = tableOf(merged).rows[0]!;
    expect(row.cells).toHaveLength(2);
    expect(row.cells[0]!.colSpan).toBe(2);
  });

  it("merges two vertical neighbours through the regular merge", () => {
    const { state, table } = fixture();
    const pair = resolveEraserPair(
      table,
      { rowIndex: 0, cellIndex: 2 },
      "bottom",
    )!;
    const merged = operations().mergeSelectedTable(
      selectEraserPair(state, table, pair),
    );
    expect(tableOf(merged).rows[0]!.cells[2]!.rowSpan).toBe(2);
  });

  it("does not match across a merged neighbour of different height", () => {
    const { state, table } = fixture();
    const merged = operations().mergeSelectedTable(
      selectEraserPair(
        state,
        table,
        resolveEraserPair(table, { rowIndex: 0, cellIndex: 2 }, "bottom")!,
      ),
    );
    // The tall right cell cannot merge sideways with only one of the left cells.
    expect(
      resolveEraserPair(
        tableOf(merged),
        { rowIndex: 0, cellIndex: 1 },
        "right",
      ),
    ).toBeNull();
  });
});
