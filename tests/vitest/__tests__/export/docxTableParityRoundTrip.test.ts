import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  insertQuickTable,
  setActiveTableAutoFit,
  setActiveTableAltText,
  setActiveTableRtl,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  getParagraphText,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

function base(): EditorState {
  const p = createEditorParagraph("");
  const state = createEditorStateFromDocument(createEditorDocument([p]));
  const at = { paragraphId: p.id, runId: "", offset: 0 };
  return { ...state, selection: { anchor: at, focus: at } };
}

const tableIn = (blocks: { type: string }[]): EditorTableNode =>
  blocks.find((block) => block.type === "table") as EditorTableNode;

describe("table parity DOCX persistence", () => {
  it("round-trips quick-table text, style, RTL and alt text", async () => {
    let state = insertQuickTable(base(), "matrix");
    state = setActiveTableRtl(state, true);
    state = setActiveTableAltText(state, {
      title: "Scores",
      description: "A 3x3 matrix of numbers",
    });

    const exported = await exportEditorDocumentToDocx(state.document);
    const xml =
      (await (
        await JSZip.loadAsync(exported)
      )
        .file("word/document.xml")
        ?.async("string")) ?? "";
    expect(xml).toContain("<w:bidiVisual");
    expect(xml).toContain("w:tblCaption");
    expect(xml).toContain("MediumShading1-Accent1");

    const reimported = await importDocxToEditorDocument(exported);
    const table = tableIn(getDocumentSectionsCanonical(reimported)[0]!.blocks);
    expect(table.style?.bidiVisual).toBe(true);
    expect(table.style?.altTitle).toBe("Scores");
    expect(table.style?.altDescription).toBe("A 3x3 matrix of numbers");
    expect(table.style?.styleId).toBe("MediumShading1-Accent1");
    expect(
      table.rows.map((row) =>
        row.cells.map((cell) =>
          cell.blocks
            .map((b) => (b.type === "paragraph" ? getParagraphText(b) : ""))
            .join(""),
        ),
      ),
    ).toEqual([
      ["", "Column A", "Column B", "Column C"],
      ["Row 1", "1", "2", "3"],
      ["Row 2", "4", "5", "6"],
      ["Row 3", "7", "8", "9"],
    ]);
  });

  it("round-trips measured AutoFit widths and the layout mode", async () => {
    let state = insertQuickTable(base(), "tabular");
    state = setActiveTableAutoFit(state, "contents", {
      availableWidthPt: 400,
      measureCell: () => ({ min: 20, max: 100 }),
    });
    const before = tableIn(
      getDocumentSectionsCanonical(state.document)[0]!.blocks,
    );
    const widths = [...(before.gridCols ?? [])];
    expect(widths.length).toBe(2);

    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const after = tableIn(getDocumentSectionsCanonical(reimported)[0]!.blocks);
    expect(after.gridCols?.map((w) => Math.round(w))).toEqual(
      widths.map((w) => Math.round(w)),
    );
    expect(after.style?.layout).toBe(before.style?.layout);
  });
});
