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
  clampTableSize,
  canGrowTableColumns,
  canGrowTableRows,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
} from "@/core/commands/table/tableCommandUtils.js";
import { insertTableAtSelection } from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  paragraphOffsetToPosition,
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

function gridState(rows: number, cols: number) {
  const first = createEditorParagraph("x");
  const table = createEditorTable(
    Array.from({ length: rows }, (_, r) =>
      createEditorTableRow(
        Array.from({ length: cols }, (_, c) =>
          createEditorTableCell([
            r === 0 && c === 0 ? first : createEditorParagraph(""),
          ]),
        ),
      ),
    ),
  );
  const state = createEditorStateFromDocument(createEditorDocument([table]));
  return {
    ...state,
    activeSectionIndex: 0,
    activeZone: "main" as const,
    selection: {
      anchor: paragraphOffsetToPosition(first, 0),
      focus: paragraphOffsetToPosition(first, 0),
    },
  };
}

function firstTable(state: ReturnType<typeof gridState>): EditorTableNode {
  return getDocumentSectionsCanonical(state.document)[0]!.blocks.find(
    (b): b is EditorTableNode => b.type === "table",
  )!;
}

describe("table size limits (Word: 32767 rows, 63 columns)", () => {
  it("exposes grow predicates at the boundary", () => {
    expect(canGrowTableRows(MAX_TABLE_ROWS - 1)).toBe(true);
    expect(canGrowTableRows(MAX_TABLE_ROWS)).toBe(false);
    expect(canGrowTableColumns(MAX_TABLE_COLUMNS - 1)).toBe(true);
    expect(canGrowTableColumns(MAX_TABLE_COLUMNS)).toBe(false);
  });

  it("clamps requested insert sizes into the limits", () => {
    expect(clampTableSize(0, -3)).toEqual({ rows: 1, cols: 1 });
    expect(clampTableSize(99999, 500)).toEqual({
      rows: MAX_TABLE_ROWS,
      cols: MAX_TABLE_COLUMNS,
    });
    expect(clampTableSize(Number.NaN, 2.9)).toEqual({ rows: 1, cols: 2 });
  });

  it("insertTableAtSelection never creates a table past the column limit", () => {
    const base = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("")]),
    );
    const next = insertTableAtSelection(base, 2, 500);
    const table = getDocumentSectionsCanonical(next.document)[0]!.blocks.find(
      (b): b is EditorTableNode => b.type === "table",
    )!;
    expect(table.rows[0]!.cells).toHaveLength(MAX_TABLE_COLUMNS);
  });

  it("blocks inserting a column in a table already at 63 columns", () => {
    const state = gridState(1, MAX_TABLE_COLUMNS);
    const next = operations().insertSelectedTableColumn(state, 1);
    expect(firstTable(next as typeof state).rows[0]!.cells).toHaveLength(
      MAX_TABLE_COLUMNS,
    );
  });

  it("still inserts a column one below the limit", () => {
    const state = gridState(1, MAX_TABLE_COLUMNS - 1);
    const next = operations().insertSelectedTableColumn(state, 1);
    expect(firstTable(next as typeof state).rows[0]!.cells).toHaveLength(
      MAX_TABLE_COLUMNS,
    );
  });

  it("blocks inserting a row in a table already at the row limit", () => {
    const state = gridState(MAX_TABLE_ROWS, 1);
    const next = operations().insertSelectedTableRow(state, 1);
    expect(firstTable(next as typeof state).rows).toHaveLength(MAX_TABLE_ROWS);
  });
});
