import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorFootnote,
  createEditorParagraph,
  createEditorParagraphFromRuns,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
  createFootnoteReferenceRun,
} from "@/core/editorState.js";
import type { EditorPageSettings } from "@/core/model.js";
import {
  projectBlocksLayout,
  projectDocumentLayout,
} from "@/layoutProjection/index.js";
import { collectPageFootnoteReferenceIds } from "@/layoutProjection/footnotePagination.js";

const A4: EditorPageSettings = {
  width: 816,
  height: 1056,
  orientation: "portrait",
  margins: {
    top: 96,
    right: 96,
    bottom: 96,
    left: 96,
    header: 48,
    footer: 48,
    gutter: 0,
  },
};

function noteParagraph(text: string, noteId?: string) {
  const paragraph = createEditorParagraphFromRuns([{ text }]);
  if (noteId) paragraph.runs.push(createFootnoteReferenceRun(noteId, "1"));
  return paragraph;
}

describe("notes/tables pagination interaction (OX-031 slice C)", () => {
  it("attributes a table-cell footnote only to the page holding its row", () => {
    // Two rows, each tall enough to occupy its own short page. The first row
    // references footnote:a, the second footnote:b. A footnote reference must
    // not be collected on a page segment that does not contain its source row.
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([
          noteParagraph("Paragraph 1"),
          noteParagraph("Paragraph 2"),
          noteParagraph("Paragraph 3"),
          noteParagraph("Paragraph 4", "footnote:a"),
        ]),
      ]),
      createEditorTableRow([
        createEditorTableCell([
          noteParagraph("Paragraph 5"),
          noteParagraph("Paragraph 6"),
          noteParagraph("Paragraph 7"),
          noteParagraph("Paragraph 8", "footnote:b"),
        ]),
      ]),
    ]);

    const pages = projectBlocksLayout({
      blocks: [table],
      pageSettings: A4,
      maxPageHeight: 70,
    });
    expect(pages.length).toBeGreaterThanOrEqual(2);

    const perPage = pages.map((page) =>
      collectPageFootnoteReferenceIds(page),
    );
    const pagesWithA = perPage.flatMap((ids, index) =>
      ids.includes("footnote:a") ? [index] : [],
    );
    const pagesWithB = perPage.flatMap((ids, index) =>
      ids.includes("footnote:b") ? [index] : [],
    );

    expect(pagesWithA).toHaveLength(1);
    expect(pagesWithB).toHaveLength(1);
    expect(pagesWithA[0]).not.toBe(pagesWithB[0]);
  });

  it("keeps a footnote in a repeated header row on every continued page", () => {
    const headerNote = createEditorFootnote([
      createEditorParagraph("header note"),
    ]);
    headerNote.id = "footnote:header";
    const header = createEditorTableRow(
      [createEditorTableCell([noteParagraph("Header", headerNote.id)])],
      { isHeader: true },
    );
    const body = createEditorTableRow([
      createEditorTableCell([
        noteParagraph("Paragraph 1"),
        noteParagraph("Paragraph 2"),
        noteParagraph("Paragraph 3"),
        noteParagraph("Paragraph 4"),
      ]),
    ]);
    const table = createEditorTable([header, body]);
    const pages = projectBlocksLayout({
      blocks: [table],
      pageSettings: A4,
      maxPageHeight: 70,
    });

    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const page of pages) {
      expect(collectPageFootnoteReferenceIds(page)).toContain(headerNote.id);
    }
  });

  it("places each split-table footnote on the page holding its row", () => {
    const noteA = createEditorFootnote([createEditorParagraph("note a")]);
    const noteB = createEditorFootnote([createEditorParagraph("note b")]);
    noteA.id = "footnote:a";
    noteB.id = "footnote:b";
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([
          noteParagraph("Paragraph 1"),
          noteParagraph("Paragraph 2"),
          noteParagraph("Paragraph 3"),
          noteParagraph("Paragraph 4", noteA.id),
        ]),
      ]),
      createEditorTableRow([
        createEditorTableCell([
          noteParagraph("Paragraph 5"),
          noteParagraph("Paragraph 6"),
          noteParagraph("Paragraph 7"),
          noteParagraph("Paragraph 8", noteB.id),
        ]),
      ]),
    ]);
    const document = createEditorDocument([table]);
    document.footnotes = {
      items: { [noteA.id]: noteA, [noteB.id]: noteB },
    };

    // A short page height forces the table to split across physical pages.
    const layout = projectDocumentLayout(document, 70, undefined, undefined, {});
    const perPage = layout.pages.map((page) => page.footnoteReferenceIds ?? []);
    const pagesWithA = perPage.flatMap((ids, index) =>
      ids.includes(noteA.id) ? [index] : [],
    );
    const pagesWithB = perPage.flatMap((ids, index) =>
      ids.includes(noteB.id) ? [index] : [],
    );

    expect(layout.pages.length).toBeGreaterThanOrEqual(2);
    expect(pagesWithA).toHaveLength(1);
    expect(pagesWithB).toHaveLength(1);
    expect(pagesWithA[0]).not.toBe(pagesWithB[0]);
    // No page reserves (and therefore renders) both notes when the table splits.
    for (const page of layout.pages) {
      expect(page.footnoteBlocks ?? []).toHaveLength(
        (page.footnoteReferenceIds ?? []).length,
      );
    }
  });
});
