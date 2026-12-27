import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorFootnote,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
  createFootnoteReferenceRun,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  getParagraphText,
  getBlockParagraphs,
  type EditorParagraphNode,
} from "@/core/model.js";
import { insertTableOfContents } from "@/core/commands/tableOfContents.js";
import { refreshTableOfContentsConvergently } from "@/core/document/tocConvergence.js";
import { createStyleRefIndex } from "@/core/document/styleReference.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

function pageField(): EditorParagraphNode {
  const p = createEditorParagraph("9");
  p.runs[0] = { ...p.runs[0]!, kind: "field", field: { type: "PAGE" } };
  return p;
}

function row(...blocks: EditorParagraphNode[]) {
  return createEditorTableRow([createEditorTableCell(blocks)]);
}

describe("body field refresh in paginated tables and documents with notes", () => {
  it("uses each row's physical page, retains the repeated header and resolves a cell bookmark", async () => {
    const header = row(pageField());
    header.isHeader = true;
    const target = createEditorParagraph("Target");
    const ref = createEditorParagraph("x");
    ref.runs[0] = {
      ...ref.runs[0]!,
      kind: "field",
      field: { type: "PAGEREF", bookmark: "Target" },
    };
    const table = createEditorTable([
      header,
      row(pageField(), ref),
      row(pageField(), target),
    ]);
    const document = createEditorDocument([table]);
    document.bookmarks = {
      items: {
        target: {
          id: "target",
          name: "Target",
          start: { paragraphId: target.id, offset: 0 },
          end: { paragraphId: target.id, offset: 6 },
        },
      },
      order: ["target"],
    };
    const original = createEditorStateFromDocument(document);
    const paginate = (doc: typeof document) => projectDocumentLayout(doc, 90);
    const result = refreshBodyFieldCaches(original, paginate);
    expect(result.layout.pages).toHaveLength(2);
    expect(result.status).toBe("updated");
    expect(result.updatedFields).toBe(3);
    const blocks = getDocumentSections(result.state.document)[0]!.blocks;
    expect(blocks.flatMap(getBlockParagraphs).map(getParagraphText)).toEqual([
      "9",
      "1",
      "2",
      "2",
      "Target",
    ]);
    expect(getBlockParagraphs(table).map(getParagraphText)).toEqual([
      "9",
      "9",
      "x",
      "9",
      "Target",
    ]);
    expect(refreshBodyFieldCaches(result.state, paginate).status).toBe(
      "unchanged",
    );
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(result.state.document),
    );
    expect(
      getDocumentSections(reopened)[0]!
        .blocks.flatMap(getBlockParagraphs)
        .map(getParagraphText),
    ).toEqual(["9", "1", "2", "2", "Target"]);
  });

  it("updates only the selected field inside a nested cell and leaves notes untouched", () => {
    const note = createEditorFootnote([pageField()]);
    const reference = createEditorParagraph("Note");
    reference.runs.push(
      createFootnoteReferenceRun(note.id, "1"),
      pageField().runs[0]!,
    );
    const inner = createEditorTable([row(pageField())]);
    const outer = createEditorTable([
      createEditorTableRow([createEditorTableCell([inner])]),
    ]);
    const document = createEditorDocument([reference, outer, pageField()]);
    document.footnotes = { items: { [note.id]: note } };
    document.endnotes = {
      items: { end: { id: "end", blocks: [pageField()] } },
    };
    const state = createEditorStateFromDocument(document, {
      paragraphIndex: 1,
      offset: 0,
    });
    const selected = refreshBodyFieldCaches(state, undefined, "selection");
    expect(selected.updatedFields).toBe(1);
    expect(
      getDocumentSections(selected.state.document)[0]!
        .blocks.flatMap(getBlockParagraphs)
        .map(getParagraphText),
    ).toEqual(["Note19", "1", "9"]);
    const all = refreshBodyFieldCaches(state);
    expect(all.updatedFields).toBe(3);
    expect(all.layout.pages[0]!.footnoteReferenceIds).toEqual([note.id]);
    expect(all.state.document.footnotes).toBe(state.document.footnotes);
    expect(all.state.document.endnotes).toBe(state.document.endnotes);
  });

  it("resolves table headings for the TOC and STYLEREF without including note headings", () => {
    const heading = createEditorParagraph("Cell heading");
    heading.style = { styleId: "Heading1" };
    const noteHeading = createEditorParagraph("Note heading");
    noteHeading.style = { styleId: "Heading1" };
    const note = createEditorFootnote([noteHeading]);
    const intro = createEditorParagraph("Intro");
    intro.runs.push(createFootnoteReferenceRun(note.id, "1"));
    const document = createEditorDocument([
      intro,
      createEditorTable([row(heading)]),
    ]);
    document.footnotes = { items: { [note.id]: note } };
    const state = insertTableOfContents(
      createEditorStateFromDocument(document),
      () => 9,
    );
    const result = refreshTableOfContentsConvergently(state);
    expect(result.status).toBe("updated");
    expect(result.updatedEntries).toBe(1);
    const blocks = getDocumentSections(result.state.document)[0]!.blocks;
    expect(blocks.flatMap(getBlockParagraphs).map(getParagraphText)).toContain(
      "Cell heading\t1",
    );
    const styles = createStyleRefIndex(result.state.document, result.layout);
    expect(styles.forPage(0, "Heading 1")).toBe("Cell heading");
  });

  it("keeps complex markers isolated between cells and refreshes an independent body field", () => {
    const begin = createEditorParagraph("");
    begin.runs[0] = {
      ...begin.runs[0]!,
      kind: "fieldChar",
      fieldChar: { kind: "begin" },
    };
    const end = createEditorParagraph("");
    end.runs[0] = {
      ...end.runs[0]!,
      kind: "fieldChar",
      fieldChar: { kind: "end" },
    };
    const table = createEditorTable([
      createEditorTableRow([
        createEditorTableCell([begin, pageField()]),
        createEditorTableCell([end]),
      ]),
    ]);
    const state = createEditorStateFromDocument(
      createEditorDocument([table, pageField()]),
    );
    const result = refreshBodyFieldCaches(state);
    expect(result.updatedFields).toBe(1);
    expect(
      getDocumentSections(result.state.document)[0]!
        .blocks.flatMap(getBlockParagraphs)
        .map(getParagraphText),
    ).toEqual(["", "9", "", "1"]);
  });
});
