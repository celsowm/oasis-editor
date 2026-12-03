import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertQuickTable } from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  getParagraphText,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";

function base(): EditorState {
  const p = createEditorParagraph("");
  const state = createEditorStateFromDocument(createEditorDocument([p]));
  return {
    ...state,
    selection: {
      anchor: { paragraphId: p.id, runId: "", offset: 0 },
      focus: { paragraphId: p.id, runId: "", offset: 0 },
    },
  };
}

function tableAfter(state: EditorState): EditorTableNode {
  return getDocumentSectionsCanonical(state.document)[0]!.blocks.find(
    (block): block is EditorTableNode => block.type === "table",
  )!;
}

function grid(table: EditorTableNode): string[][] {
  return table.rows.map((row) =>
    row.cells.map((cell) =>
      cell.blocks
        .map((block) =>
          block.type === "paragraph" ? getParagraphText(block) : "",
        )
        .join(""),
    ),
  );
}

describe("quick tables", () => {
  it("tabular matches the WordCraft reference list", () => {
    const table = tableAfter(insertQuickTable(base(), "tabular"));
    expect(grid(table)).toEqual([
      ["Item", "Needed"],
      ["Books", "1"],
      ["Magazines", "3"],
      ["Notebooks", "1"],
      ["Paper pads", "1"],
      ["Pens", "3"],
      ["Pencils", "2"],
    ]);
    expect(table.style?.styleId).toBe("MediumShading1-Accent1");
    expect(table.style?.tblLook?.firstRow).toBe(true);
  });

  it("matrix matches the WordCraft reference grid", () => {
    const table = tableAfter(insertQuickTable(base(), "matrix"));
    expect(grid(table)).toEqual([
      ["", "Column A", "Column B", "Column C"],
      ["Row 1", "1", "2", "3"],
      ["Row 2", "4", "5", "6"],
      ["Row 3", "7", "8", "9"],
    ]);
    expect(table.style?.tblLook?.firstCol).toBe(true);
  });

  it("calendar lays out the month Monday-first", () => {
    // October 2026 starts on a Thursday and has 31 days.
    const table = tableAfter(
      insertQuickTable(base(), "calendar", new Date(2026, 9, 15)),
    );
    const rows = grid(table);
    expect(rows[0]).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
    expect(rows[1]).toEqual(["", "", "", "1", "2", "3", "4"]);
    expect(rows[rows.length - 1]!.filter(Boolean).slice(-1)).toEqual(["31"]);
    expect(rows.flat().filter((cell) => /^\d+$/.test(cell))).toHaveLength(31);
    expect(table.style?.styleId).toBe("TableGrid");
  });

  it("handles a month that needs six weeks and a leap February", () => {
    // August 2026 starts on Saturday: 6 week rows + header.
    expect(
      tableAfter(insertQuickTable(base(), "calendar", new Date(2026, 7, 1)))
        .rows,
    ).toHaveLength(7);
    // February 2028 (leap) starts on Tuesday: 29 days.
    const feb = grid(
      tableAfter(insertQuickTable(base(), "calendar", new Date(2028, 1, 10))),
    );
    expect(feb.flat().filter((cell) => /^\d+$/.test(cell))).toHaveLength(29);
  });

  it("places the caret in the first cell and keeps the surrounding paragraph", () => {
    const next = insertQuickTable(base(), "matrix");
    expect(
      getDocumentSectionsCanonical(next.document)[0]!.blocks[0]!.type,
    ).toBe("paragraph");
    expect(next.selection.focus.paragraphId).toBe(
      tableAfter(next).rows[0]!.cells[0]!.blocks[0]!.id,
    );
  });
});
