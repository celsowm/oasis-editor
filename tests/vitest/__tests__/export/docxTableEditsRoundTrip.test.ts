import JSZip from "jszip";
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
  createTableStyle,
  evaluateActiveTableFormula,
  resolveEraserPair,
  selectEraserPair,
  setTableCellAlignment,
  setTableCellBorders,
  deleteTableStyle,
  modifyTableStyle,
  distributeSelectedTableColumns,
  distributeSelectedTableRows,
  sortActiveTable,
  splitActiveTableAtRow,
  deleteActiveTableCell,
  convertActiveTableToText,
  deleteActiveTable,
  setActiveTableCellMargins,
  setActiveTableStyleValue,
  setActiveTableColumnWidth,
  setActiveTableRowHeight,
  setTableCellStyleValue,
  toggleRepeatHeaderRows,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  getParagraphText,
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

  it("keeps row/column inserts, distribution, sort, split table and cell deletion", async () => {
    let state = start();
    state = ops.insertSelectedTableRow(state, -1);
    state = caretIn(state, 1, 1);
    state = ops.insertSelectedTableColumn(state, -1);
    state = distributeSelectedTableRows(state);
    state = distributeSelectedTableColumns(state);
    state = setTableCellStyleValue(state, "verticalAlign", "top");
    state = caretIn(state, 1, 0);
    state = sortActiveTable(state, "descending");
    const sorted = tableOf(state);
    state = caretIn(state, 2, 0);
    state = splitActiveTableAtRow(state);

    const doc = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const blocks = getDocumentSectionsCanonical(doc)[0]!.blocks;
    const tables = blocks.filter(
      (block): block is EditorTableNode => block.type === "table",
    );
    expect(tables.length).toBe(
      getDocumentSectionsCanonical(state.document)[0]!.blocks.filter(
        (block) => block.type === "table",
      ).length,
    );
    expect(tables.length).toBeGreaterThanOrEqual(2);
    expect(tables[0]!.rows[0]!.cells).toHaveLength(
      sorted.rows[0]!.cells.length,
    );
    expect(tables[0]!.gridCols).toHaveLength(sorted.gridCols!.length);
    const text = (table: EditorTableNode): string[] =>
      table.rows.map((row) =>
        row.cells
          .map((cell) =>
            cell.blocks
              .map((b) => (b.type === "paragraph" ? getParagraphText(b) : ""))
              .join(""),
          )
          .join("|"),
      );
    const original = getDocumentSectionsCanonical(state.document)[0]!
      .blocks.filter(
        (block): block is EditorTableNode => block.type === "table",
      )
      .map(text);
    expect(tables.map(text)).toEqual(original);
  });

  it("converts a table to text and deletes cells/tables without leaving a broken file", async () => {
    let state = start();
    const withCellDeleted = deleteActiveTableCell(state);
    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(withCellDeleted.document),
    );
    expect(
      getDocumentSectionsCanonical(reimported)[0]!.blocks.length,
    ).toBeGreaterThan(0);

    state = convertActiveTableToText(state);
    const asText = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const blocks = getDocumentSectionsCanonical(asText)[0]!.blocks;
    expect(blocks.some((block) => block.type === "table")).toBe(false);
    expect(
      blocks
        .map((b) => (b.type === "paragraph" ? getParagraphText(b) : ""))
        .join("\n"),
    ).toContain("r0c0");

    const removed = deleteActiveTable(start());
    expect(
      getDocumentSectionsCanonical(
        await importDocxToEditorDocument(
          await exportEditorDocumentToDocx(removed.document),
        ),
      )[0]!.blocks.some((block) => block.type === "table"),
    ).toBe(false);
  });

  it("keeps ascending sort, bottom alignment and the remaining look flags", async () => {
    let state = start();
    state = setTableCellStyleValue(state, "verticalAlign", "bottom");
    state = setActiveTableStyleValue(state, tableOf(state).id, "tblLook", {
      firstRow: false,
      lastRow: false,
      firstCol: false,
      lastCol: true,
      noHBand: true,
      noVBand: false,
    });
    state = caretIn(state, 0, 0);
    state = sortActiveTable(state, "ascending");
    const doc = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const after = getDocumentSectionsCanonical(doc)[0]!
      .blocks[0] as EditorTableNode;
    expect(after.style?.tblLook?.lastCol).toBe(true);
    expect(after.style?.tblLook?.noHBand).toBe(true);
    expect(after.rows[0]!.cells[0]!.style?.verticalAlign).toBe("bottom");
    expect(
      after.rows.map((row) =>
        row.cells[0]!.blocks.map((b) =>
          b.type === "paragraph" ? getParagraphText(b) : "",
        ).join(""),
      ),
    ).toEqual(
      tableOf(state).rows.map((row) =>
        row.cells[0]!.blocks.map((b) =>
          b.type === "paragraph" ? getParagraphText(b) : "",
        ).join(""),
      ),
    );
  });

  it("persists a custom table style definition and its modification", async () => {
    const created = createTableStyle(start(), {
      name: "Parity Style",
      headerRow: { fill: "#112233", bold: true },
    });
    expect(created.styleId).not.toBeNull();
    const state = modifyTableStyle(
      created.state,
      { bandedRows: { fill: "#eeeeee" } },
      created.styleId!,
    );
    const exported = await exportEditorDocumentToDocx(state.document);
    const xml =
      (await (
        await JSZip.loadAsync(exported)
      )
        .file("word/styles.xml")
        ?.async("string")) ?? "";
    expect(xml).toContain("Parity Style");
    expect(xml).toMatch(/112233/i);
    const reimported = await importDocxToEditorDocument(exported);
    expect(
      Object.values(reimported.styles ?? {}).some(
        (style) => style.name === "Parity Style" && style.type === "table",
      ),
    ).toBe(true);
  });

  it("drops a deleted custom table style from the exported package", async () => {
    const created = createTableStyle(start(), { name: "Short Lived" });
    const gone = deleteTableStyle(created.state, created.styleId!);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(gone.document),
    );
    const xml = (await zip.file("word/styles.xml")?.async("string")) ?? "";
    expect(xml).not.toContain("Short Lived");
  });

  it("keeps cell alignment, painted borders, formula results and eraser merges", async () => {
    let state = start();
    state = setTableCellAlignment(state, "center", "middle");
    state = setTableCellBorders(state, {
      width: 2,
      type: "dashed",
      color: "#ff0000",
    });
    state = caretIn(state, 0, 1);
    state = setTableCellStyleValue(state, "horizontalAlign", "right");
    // Formula: put numbers in column 2 and sum them into the last row.
    const numeric = (value: string): EditorState => {
      const table = tableOf(state);
      return {
        ...state,
        document: {
          ...state.document,
          sections: getDocumentSectionsCanonical(state.document).map(
            (section) => ({
              ...section,
              blocks: section.blocks.map((block) =>
                block === table
                  ? {
                      ...table,
                      rows: table.rows.map((row, r) => ({
                        ...row,
                        cells: row.cells.map((cell, c) =>
                          c === 2 && r < 2
                            ? {
                                ...cell,
                                blocks: [createEditorParagraph(value)],
                              }
                            : cell,
                        ),
                      })),
                    }
                  : block,
              ),
            }),
          ),
        },
      };
    };
    state = numeric("4");
    state = caretIn(state, 2, 2);
    state = evaluateActiveTableFormula(state, "=SUM(ABOVE)");
    const sumText = (table: EditorTableNode): string =>
      getParagraphText(table.rows[2]!.cells[2]!.blocks[0] as never);
    expect(sumText(tableOf(state))).toBe("8");

    // Eraser: merge across the border between (0,0) and (0,1).
    const pair = resolveEraserPair(
      tableOf(state),
      { rowIndex: 0, cellIndex: 0 },
      "right",
    )!;
    state = ops.mergeSelectedTable(
      selectEraserPair(state, tableOf(state), pair),
    );

    const after = getDocumentSectionsCanonical(
      await importDocxToEditorDocument(
        await exportEditorDocumentToDocx(state.document),
      ),
    )[0]!.blocks[0] as EditorTableNode;
    expect(after.rows[0]!.cells[0]!.colSpan).toBe(2);
    expect(sumText(after)).toBe("8");
    const lower = after.rows[0]!.cells[0]!.style;
    expect(lower?.borderTop?.type).toBe("dashed");
    expect(lower?.borderTop?.color.toLowerCase()).toContain("ff0000");
    const para = after.rows[0]!.cells[0]!.blocks[0] as {
      style?: { align?: string; alignment?: string };
    };
    expect(
      lower?.horizontalAlign ?? para.style?.align ?? para.style?.alignment,
    ).toBe("center");
    expect(lower?.verticalAlign).toBe("middle");
  });

  it("keeps a row shortened by Delete Cells", async () => {
    const state = deleteActiveTableCell(caretIn(start(), 1, 1));
    expect(tableOf(state).rows[1]!.cells).toHaveLength(2);
    const after = getDocumentSectionsCanonical(
      await importDocxToEditorDocument(
        await exportEditorDocumentToDocx(state.document),
      ),
    )[0]!.blocks[0] as EditorTableNode;
    expect(after.rows.map((row) => row.cells.length)).toEqual([3, 2, 3]);
    expect(getParagraphText(after.rows[1]!.cells[1]!.blocks[0] as never)).toBe(
      "r1c2",
    );
  });
});
