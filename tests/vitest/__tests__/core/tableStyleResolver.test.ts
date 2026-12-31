import { describe, expect, it } from "vitest";
import { buildSegmentTable } from "@/core/tableLayout.js";
import {
  createEditorParagraph,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  resolveEffectiveTableCellFormatting,
  type EditorNamedStyle,
} from "@/core/model.js";

describe("table style resolver", () => {
  it("uses the source row for conditional styles on a continuation page", () => {
    const table = createEditorTable(
      ["first", "second", "third"].map((text) =>
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph(text)]),
        ]),
      ),
    );
    table.style = {
      tblLook: {
        firstRow: true,
        lastRow: true,
        firstCol: false,
        lastCol: false,
        noHBand: true,
        noVBand: true,
      },
      conditionalFormats: {
        firstRow: { textStyle: { bold: true } },
        lastRow: { textStyle: { italic: true } },
      },
    };
    const segment = buildSegmentTable(table, {
      startRowIndex: 1,
      endRowIndex: 2,
      repeatedHeaderRowCount: 0,
    });
    const cell = resolveEffectiveTableCellFormatting({
      table: segment,
      rowIndex: 0,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
    });
    expect(cell.conditionalKeys).not.toContain("firstRow");
    expect(cell.conditionalKeys).not.toContain("lastRow");
  });
  it("resolves basedOn, conditions, and direct overrides without materializing", () => {
    const styles: Record<string, EditorNamedStyle> = {
      Base: {
        id: "Base",
        name: "Base",
        type: "table",
        isDefault: true,
        tableStyle: {
          defaultCellMargins: { top: 6, left: 8 },
          conditionalFormats: {
            wholeTable: { cellStyle: { noWrap: true } },
            firstRow: {
              cellStyle: { shading: "#00ff00" },
              textStyle: { bold: true },
            },
          },
        },
      },
      Derived: {
        id: "Derived",
        name: "Derived",
        type: "table",
        basedOn: "Base",
        tableStyle: {
          conditionalFormats: {
            firstRow: { textStyle: { color: "#ffffff" } },
          },
        },
      },
    };
    const firstCell = createEditorTableCell([createEditorParagraph("head")]);
    firstCell.style = { shading: "#ff0000" };
    const table = createEditorTable([
      createEditorTableRow([firstCell]),
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("body")]),
      ]),
    ]);
    table.style = {
      styleId: "Derived",
      tblLook: {
        firstRow: true,
        lastRow: false,
        firstCol: false,
        lastCol: false,
        noHBand: true,
        noVBand: true,
      },
    };

    const header = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 0,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
      styles,
    });
    expect(header.cellStyle).toMatchObject({
      shading: "#ff0000",
      noWrap: true,
      paddingTop: 6,
      paddingLeft: 8,
    });
    expect(header.textStyle).toMatchObject({ bold: true, color: "#ffffff" });
    expect(firstCell.style).toEqual({ shading: "#ff0000" });
  });

  it("applies conditional tblPr, trPr, and full tcPr from a tblStylePr bucket", () => {
    const styles: Record<string, EditorNamedStyle> = {
      Cond: {
        id: "Cond",
        name: "Cond",
        type: "table",
        isDefault: true,
        tableStyle: {
          conditionalFormats: {
            firstRow: {
              // Full w:tcPr (not just shading/borders): vertical alignment plus
              // a cell border edge.
              cellStyle: {
                verticalAlign: "middle",
                borderBottom: { width: 2, type: "solid", color: "#123456" },
              },
              // Conditional w:trPr -> row style.
              rowStyle: { height: 48 },
              // Conditional w:tblPr -> table style override for matching cells.
              tableStyle: { cellSpacing: 12 },
            },
          },
        },
      },
    };
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("header")]),
      ]),
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("body")]),
      ]),
    ]);
    table.style = {
      styleId: "Cond",
      tblLook: {
        firstRow: true,
        lastRow: false,
        firstCol: false,
        lastCol: false,
        noHBand: true,
        noVBand: true,
      },
    };

    const header = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 0,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
      styles,
    });
    expect(header.cellStyle).toMatchObject({
      verticalAlign: "middle",
      borderBottom: { width: 2, type: "solid", color: "#123456" },
    });
    expect(header.rowStyle).toMatchObject({ height: 48 });
    expect(header.tableStyle).toMatchObject({ cellSpacing: 12 });

    // The non-first row gets none of the firstRow conditional props.
    const body = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 1,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
      styles,
    });
    expect(body.cellStyle.verticalAlign).toBeUndefined();
    expect(body.rowStyle.height).toBeUndefined();
  });

  it("applies first-column and last-column conditionals to logical RTL columns", () => {
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("A")]),
        createEditorTableCell([createEditorParagraph("B")]),
        createEditorTableCell([createEditorParagraph("C")]),
      ]),
    ]);
    table.style = {
      bidiVisual: true,
      tblLook: {
        firstRow: true,
        lastRow: false,
        firstCol: true,
        lastCol: true,
        noHBand: false,
        noVBand: false,
      },
      conditionalFormats: {
        firstCol: { cellStyle: { shading: "#FF0000" } },
        lastCol: { cellStyle: { shading: "#0000FF" } },
      },
    };
    // In a three-column RTL table the first logical column is the rightmost
    // visual column (visual index 2), and the last logical column is index 0.
    const logicalFirst = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 0,
      cellIndex: 0,
      visualColumnIndex: 2,
      columnCount: 3,
    });
    const logicalLast = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 0,
      cellIndex: 2,
      visualColumnIndex: 0,
      columnCount: 3,
    });
    expect(logicalFirst.cellStyle.shading).toBe("#FF0000");
    expect(logicalLast.cellStyle.shading).toBe("#0000FF");
  });

  it("places outer side borders on a row's own first and last cells when grid columns are skipped", () => {
    const full = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("A")]),
      createEditorTableCell([createEditorParagraph("B")]),
      createEditorTableCell([createEditorParagraph("C")]),
    ]);
    const shifted = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("D")]),
      createEditorTableCell([createEditorParagraph("E")]),
    ]);
    shifted.style = { gridBefore: 1 };
    const clipped = createEditorTableRow([
      createEditorTableCell([createEditorParagraph("F")]),
      createEditorTableCell([createEditorParagraph("G")]),
    ]);
    clipped.style = { gridAfter: 1 };
    const table = createEditorTable([full, shifted, clipped]);
    table.style = {
      borders: {
        borderLeft: { width: 3, type: "solid", color: "#111111" },
        borderRight: { width: 3, type: "solid", color: "#222222" },
        borderInsideV: { width: 1, type: "solid", color: "#999999" },
      },
    };
    const shiftedFirst = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 1,
      cellIndex: 0,
      visualColumnIndex: 1,
      columnCount: 3,
    });
    const clippedLast = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 2,
      cellIndex: 1,
      visualColumnIndex: 1,
      columnCount: 3,
    });
    expect(shiftedFirst.cellStyle.borderLeft).toMatchObject({
      width: 3,
      color: "#111111",
    });
    expect(clippedLast.cellStyle.borderRight).toMatchObject({
      width: 3,
      color: "#222222",
    });
  });

  it("applies w:tblPrEx row exceptions over the table's own borders", () => {
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("exception row")]),
      ]),
      createEditorTableRow([
        createEditorTableCell([createEditorParagraph("normal row")]),
      ]),
    ]);
    table.style = {
      borders: {
        borderTop: { width: 1, type: "solid", color: "#000000" },
        borderInsideH: { width: 1, type: "solid", color: "#000000" },
      },
    };
    // Row 0 overrides the table's top border via tblPrEx.
    table.rows[0]!.propertyExceptions = {
      borders: {
        borderTop: { width: 3, type: "dashed", color: "#ff0000" },
      },
    };

    const exceptionRow = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 0,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
    });
    const normalRow = resolveEffectiveTableCellFormatting({
      table,
      rowIndex: 1,
      cellIndex: 0,
      visualColumnIndex: 0,
      columnCount: 1,
    });

    // The exception row's top edge uses the tblPrEx border...
    expect(exceptionRow.cellStyle.borderTop).toMatchObject({
      width: 3,
      type: "dashed",
      color: "#ff0000",
    });
    // ...while other rows still see the table's own border (interior edge here).
    expect(normalRow.cellStyle.borderTop).toMatchObject({
      width: 1,
      color: "#000000",
    });
  });
});
