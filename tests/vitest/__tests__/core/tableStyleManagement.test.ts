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
  canDeleteTableStyle,
  canModifyTableStyle,
  createTableStyle,
  deleteTableStyle,
  isBuiltinTableStyle,
  modifyTableStyle,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";

function fixture(styleId?: string): EditorState {
  const p = createEditorParagraph("a");
  const table = createEditorTable([
    createEditorTableRow([createEditorTableCell([p])]),
  ]);
  if (styleId) table.style = { styleId };
  const state = createEditorStateFromDocument(createEditorDocument([table]));
  return {
    ...state,
    selection: {
      anchor: { paragraphId: p.id, runId: "", offset: 0 },
      focus: { paragraphId: p.id, runId: "", offset: 0 },
    },
  };
}

const tableOf = (state: EditorState): EditorTableNode =>
  getDocumentSectionsCanonical(state.document)[0]!.blocks[0] as EditorTableNode;

describe("table style management", () => {
  it("creates a custom table style from regions", () => {
    const { state, styleId } = createTableStyle(fixture(), {
      name: "Quarterly Report",
      headerRow: { fill: "336699", bold: true, color: "FFFFFF" },
      bandedRows: { fill: "EEEEEE" },
      bandSize: 2,
    });
    expect(styleId).toBe("QuarterlyReport");
    const style = state.document.styles![styleId!]!;
    expect(style).toMatchObject({
      type: "table",
      name: "Quarterly Report",
      customStyle: true,
      basedOn: "TableNormal",
    });
    expect(style.tableStyle?.rowBandSize).toBe(2);
    expect(style.tableStyle?.conditionalFormats?.firstRow).toEqual({
      shading: "#336699",
      textStyle: { bold: true, color: "#FFFFFF" },
    });
    expect(style.tableStyle?.conditionalFormats?.band1Horz).toEqual({
      shading: "#EEEEEE",
    });
  });

  it("maps borders and keeps ids unique", () => {
    const first = createTableStyle(fixture(), {
      name: "Boxed",
      wholeTable: { borders: true, borderColor: "FF0000", borderWidth: 1 },
    });
    const second = createTableStyle(first.state, { name: "Boxed" });
    expect(second.styleId).toBe("Boxed2");
    expect(
      first.state.document.styles!.Boxed!.tableStyle?.conditionalFormats
        ?.wholeTable?.borders?.borderTop,
    ).toEqual({ type: "solid", width: 1, color: "#FF0000" });
  });

  it("rejects empty names and applies to the active table on request", () => {
    const base = fixture();
    expect(createTableStyle(base, { name: "  " })).toEqual({
      state: base,
      styleId: null,
    });
    const { state, styleId } = createTableStyle(base, {
      name: "Applied",
      apply: true,
    });
    expect(tableOf(state).style?.styleId).toBe(styleId);
  });

  it("modifies a custom style but never a built-in one", () => {
    const { state, styleId } = createTableStyle(fixture(), {
      name: "Mine",
      headerRow: { bold: true },
    });
    const applied = {
      ...state,
      document: state.document,
    } as EditorState;
    const modified = modifyTableStyle(
      applied,
      {
        name: "Renamed",
        headerRow: { fill: "000000", italic: true },
      },
      styleId!,
    );
    const style = modified.document.styles![styleId!]!;
    expect(style.name).toBe("Renamed");
    expect(style.tableStyle?.conditionalFormats?.firstRow).toMatchObject({
      shading: "#000000",
      textStyle: { bold: true, italic: true },
    });

    const builtin = fixture("TableGrid");
    expect(isBuiltinTableStyle(builtin.document.styles, "TableGrid")).toBe(
      true,
    );
    expect(canModifyTableStyle(builtin)).toBe(false);
    expect(modifyTableStyle(builtin, { name: "x" })).toBe(builtin);
  });

  it("deletes a custom style, resets tables and re-parents dependents", () => {
    const a = createTableStyle(fixture(), { name: "Base", apply: true });
    const b = createTableStyle(a.state, {
      name: "Child",
      basedOn: a.styleId!,
    });
    expect(canDeleteTableStyle(b.state, a.styleId!)).toBe(true);
    const next = deleteTableStyle(b.state, a.styleId!);
    expect(next.document.styles![a.styleId!]).toBeUndefined();
    expect(next.document.styles![b.styleId!]!.basedOn).toBe("TableNormal");
    expect(tableOf(next).style?.styleId).toBeUndefined();
  });

  it("cannot delete built-in or unknown styles", () => {
    const builtin = fixture("TableGrid");
    expect(deleteTableStyle(builtin)).toBe(builtin);
    expect(deleteTableStyle(builtin, "Nope")).toBe(builtin);
  });
});
