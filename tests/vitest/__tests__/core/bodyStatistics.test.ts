import { describe, expect, it } from "vitest";
import { getBodyStatistics } from "@/core/document/bodyStatistics.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";

describe("main story statistics", () => {
  it("counts numbered labels, split runs and nested table paragraphs", () => {
    const numbered = createEditorParagraphFromRuns([
      { text: "guarda-" },
      { text: "chuva 42 —" },
    ]);
    numbered.list = { kind: "ordered" };
    const bullet = createEditorParagraph("東京かな");
    bullet.list = { kind: "bullet" };
    const table = createEditorTable([
      createEditorTableRow([createEditorTableCell([bullet])]),
    ]);
    const document = createEditorDocument([
      numbered,
      table,
      createEditorParagraph(),
    ]);
    document.sections![0]!.header = [createEditorParagraph("Page header")];
    expect(getBodyStatistics(document)).toEqual({ words: 7, paragraphs: 3 });
  });
});
