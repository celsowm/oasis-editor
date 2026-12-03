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
  applyTableBorderPreset,
  setActiveTableCellMargins,
  setActiveTableStyleValue,
  setActiveTableColumnWidth,
  setActiveTableRowHeight,
  setTableCellStyleValue,
  toggleRepeatHeaderRows,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import { createEditorTableOperations } from "@/app/controllers/useEditorTableOperations.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

const ops = createEditorTableOperations({
  applyTransactionalState: (): void => undefined,
  applySelectionToStatePreservingStructure: (current, selection) => ({
    ...current,
    selection,
  }),
  focusInput: (): void => undefined,
});

function start(): EditorState {
  const cell = (text: string) =>
    createEditorTableCell([createEditorParagraph(text)]);
  const table = createEditorTable(
    [0, 1, 2].map((r) =>
      createEditorTableRow([0, 1, 2].map((c) => cell(`r${r}c${c}`))),
    ),
    [100, 100, 100],
  );
  const state = createEditorStateFromDocument(createEditorDocument([table]));
  return caretIn(state, 0, 0);
}

function tableOf(state: EditorState): EditorTableNode {
  return getDocumentSectionsCanonical(state.document)[0]!
    .blocks[0] as EditorTableNode;
}

function caretIn(state: EditorState, row: number, col: number): EditorState {
  const paragraph = tableOf(state).rows[row]!.cells[col]!.blocks[0]!;
  if (paragraph.type !== "paragraph") throw new Error("paragraph expected");
  const at = paragraphOffsetToPosition(paragraph, 0);
  return { ...state, selection: { anchor: at, focus: at } };
}

describe("table structural edits survive DOCX export and re-import", () => {
  it("keeps rows, columns, merges, header, heights, widths and margins", async () => {
    let state = start();
    state = toggleRepeatHeaderRows(state);
    state = setActiveTableRowHeight(state, { height: 36 });
    state = setActiveTableColumnWidth(state, "120pt");
    state = setActiveTableCellMargins(state, {
      top: 5,
      right: 6,
      bottom: 7,
      left: 8,
    });
    state = setTableCellStyleValue(state, "verticalAlign", "middle");
    state = ops.insertSelectedTableRow(state, 1);
    state = ops.insertSelectedTableColumn(state, 1);
    state = caretIn(state, 2, 0);
    state = ops.mergeSelectedTable({
      ...state,
      selection: {
        anchor: state.selection.anchor,
        focus: paragraphOffsetToPosition(
          tableOf(state).rows[2]!.cells[1]!.blocks[0] as never,
          0,
        ),
      },
    });
    const before = tableOf(state);

    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const after = getDocumentSectionsCanonical(reimported)[0]!
      .blocks[0] as EditorTableNode;

    expect(after.rows).toHaveLength(before.rows.length);
    expect(after.rows.map((r) => r.cells.length)).toEqual(
      before.rows.map((r) => r.cells.length),
    );
    expect(after.rows[2]!.cells[0]!.colSpan).toBe(2);
    expect(after.rows[0]!.isHeader ?? after.rows[0]!.style?.isHeader).toBe(
      true,
    );
    expect(after.gridCols).toHaveLength(before.gridCols!.length);
    expect(after.gridCols![0]).toBeCloseTo(before.gridCols![0]!, 0);
    expect(String(after.rows[0]!.style?.height)).toBe(
      String(before.rows[0]!.style?.height),
    );
    const cell = after.rows[0]!.cells[0]!.style;
    expect(cell?.paddingTop).toBeCloseTo(5, 0);
    expect(cell?.paddingLeft).toBeCloseTo(8, 0);
    expect(cell?.verticalAlign).toBe("middle");
  });

  it("keeps shading, borders, look flags, direction, deletions and cell splits", async () => {
    let state = start();
    state = setTableCellStyleValue(state, "shading", "#ffcc00");
    state = setTableCellStyleValue(state, "textDirection", "tbRl");
    state = applyTableBorderPreset(state, "all");
    state = setActiveTableStyleValue(state, tableOf(state).id, "tblLook", {
      firstRow: true,
      lastRow: true,
      firstCol: true,
      lastCol: false,
      noHBand: false,
      noVBand: true,
    });
    state = setActiveTableStyleValue(
      state,
      tableOf(state).id,
      "styleId",
      "TableGrid",
    );
    state = caretIn(state, 2, 2);
    state = ops.deleteSelectedTableRow(state);
    state = caretIn(state, 0, 2);
    state = ops.deleteSelectedTableColumn(state);
    state = caretIn(state, 1, 1);
    state = ops.splitSelectedTableCell(state);
    const before = tableOf(state);

    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const after = getDocumentSectionsCanonical(reimported)[0]!
      .blocks[0] as EditorTableNode;

    expect(after.rows).toHaveLength(before.rows.length);
    expect(after.rows.map((r) => r.cells.length)).toEqual(
      before.rows.map((r) => r.cells.length),
    );
    const first = after.rows[0]!.cells[0]!.style;
    expect(first?.shading?.toLowerCase()).toContain("ffcc00");
    expect(first?.textDirection).toBe("tbRl");
    expect(first?.borderTop?.type).toBe(
      before.rows[0]!.cells[0]!.style?.borderTop?.type,
    );
    expect(after.style?.tblLook?.firstRow).toBe(true);
    expect(after.style?.tblLook?.lastRow).toBe(true);
    expect(after.style?.tblLook?.firstCol).toBe(true);
    expect(after.style?.tblLook?.noVBand).toBe(true);
    expect(after.style?.styleId).toBe("TableGrid");
  });
});
