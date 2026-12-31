import { describe, expect, it } from "vitest";
import { evaluateFormula } from "@/core/document/formulaFields.js";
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
  type EditorParagraphNode,
  type EditorState,
  type EditorTableNode,
  type EditorTextRun,
} from "@/core/model.js";
import { evaluateActiveTableFormula } from "@/core/commands/table.js";
import { refreshVariableFieldCaches } from "@/core/document/variableFields.js";

function placeCaretIn(state: EditorState, paragraphId: string): EditorState {
  return {
    ...state,
    selection: {
      anchor: { paragraphId, runId: "", offset: 0 },
      focus: { paragraphId, runId: "", offset: 0 },
    },
  };
}

function paragraphText(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run) => run.text).join("");
}

const ctrl = (
  id: string,
  kind: "begin" | "separate" | "end",
): EditorTextRun => ({
  id,
  kind: "fieldChar",
  text: "",
  fieldChar: { kind },
});
const instr = (id: string, raw: string): EditorTextRun => ({
  id,
  kind: "fieldInstruction",
  text: "",
  fieldInstruction: raw,
});
function formulaParagraph(id: string, raw: string, result = ""): EditorParagraphNode {
  const paragraph = createEditorParagraph("");
  paragraph.id = id;
  paragraph.runs = [
    ctrl(`${id}:b`, "begin"),
    instr(`${id}:i`, raw),
    ctrl(`${id}:s`, "separate"),
    { id: `${id}:r`, kind: "text", text: result },
    ctrl(`${id}:e`, "end"),
  ];
  return paragraph;
}

describe("formula field cell references and table formulas", () => {
  it("evaluates A1 references, ranges and directional ranges", () => {
    const cells = { A1: "10", A2: "20", B1: "5", B2: "text" };
    expect(evaluateFormula("A1+B1*2", { cells })).toBe(20);
    expect(evaluateFormula("SUM(A1:A2)+B1", { cells })).toBe(35);
    expect(evaluateFormula("COUNT(A1:B2)", { cells })).toBe(3);
    expect(evaluateFormula("AVERAGE(A1:A2)", { cells })).toBe(15);
    expect(evaluateFormula("SUM(ABOVE)", { directionValues: { ABOVE: [1, 2, 3] } })).toBe(6);
    expect(evaluateFormula("A1/0", { cells })).toBeUndefined();
  });

  it("evaluates cell-reference and range formulas in an active table cell", () => {
    const active = createEditorParagraph("");
    const table = createEditorTable(
      [
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("Item")]),
          createEditorTableCell([createEditorParagraph("Value")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("a")]),
          createEditorTableCell([createEditorParagraph("10")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("b")]),
          createEditorTableCell([createEditorParagraph("20")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("total")]),
          createEditorTableCell([active]),
        ]),
      ],
      [120, 160],
    );
    const state = placeCaretIn(
      createEditorStateFromDocument(createEditorDocument([table])),
      active.id,
    );
    const evaluate = (formula: string) => {
      const next = evaluateActiveTableFormula(state, formula);
      const read = getDocumentSectionsCanonical(next.document)[0]!.blocks[0] as EditorTableNode;
      return paragraphText(read.rows[3]!.cells[1]!.blocks[0] as EditorParagraphNode);
    };
    expect(evaluate("=B2+B3")).toBe("30");
    expect(evaluate("=SUM(B2:B3)")).toBe("30");
    expect(evaluate("=B2*2+AVERAGE(B2:B3)")).toBe("35");
    expect(evaluate("=SUM(ABOVE)")).toBe("30");
  });

  it("refreshes formula fields inside table cells with A1 cell context", () => {
    const formula = formulaParagraph("formula", " =A1+B1 ", "0");
    const table = createEditorTable(
      [
        createEditorTableRow([
          createEditorTableCell([createEditorParagraph("10")]),
          createEditorTableCell([createEditorParagraph("20")]),
        ]),
        createEditorTableRow([
          createEditorTableCell([formula]),
          createEditorTableCell([createEditorParagraph("unused")]),
        ]),
      ],
      [100, 100],
    );
    const state = createEditorStateFromDocument(createEditorDocument([table]));
    const result = refreshVariableFieldCaches(state);
    expect(result.updated).toBe(1);
    const read = getDocumentSectionsCanonical(result.state.document)[0]!
      .blocks[0] as EditorTableNode;
    expect(
      paragraphText(read.rows[1]!.cells[0]!.blocks[0] as EditorParagraphNode),
    ).toBe("30");
  });
});
