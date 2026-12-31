import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  getParagraphText,
  type EditorParagraphNode,
} from "@/core/model.js";
import { insertTableOfContents } from "@/core/commands/tableOfContents.js";
import { findQualifiedTocRegion } from "@/core/document/tocFields.js";
import { refreshTableOfContentsConvergently } from "@/core/document/tocConvergence.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

function tocEntries(document: Awaited<ReturnType<typeof createEditorDocument>>) {
  const blocks = getDocumentSections(document)[0]!.blocks;
  const region = findQualifiedTocRegion(blocks)!;
  return blocks
    .slice(region.startBlockIndex + 1, region.endBlockIndex)
    .map((block) => (block.type === "paragraph" ? getParagraphText(block) : ""));
}

describe("chapter-prefixed TOC page labels", () => {
  it("refreshes TOC entries with chapter numbers and round-trips through DOCX", async () => {
    const heading = createEditorParagraph("Chapter One");
    heading.style = { styleId: "heading1" };
    heading.list = { kind: "ordered", level: 0, instanceId: "chapters" };
    const body = createEditorParagraph("Body");
    const base = createEditorDocument([heading, body]);
    const section = getDocumentSections(base)[0]!;
    const document = {
      ...base,
      sections: [
        {
          ...section,
          pageNumbering: {
            start: 1,
            format: "decimal",
            chapterStyle: "heading1",
            chapterSeparator: "period",
          },
        },
      ],
    };
    const state = insertTableOfContents(createEditorStateFromDocument(document));
    const refreshed = refreshTableOfContentsConvergently(state);
    expect(refreshed.status).toBe("updated");
    expect(tocEntries(refreshed.state.document)).toEqual(["Chapter One\t1.1"]);
    expect(refreshTableOfContentsConvergently(refreshed.state).status).toBe(
      "unchanged",
    );
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(refreshed.state.document),
    );
    expect(tocEntries(reopened)).toEqual(["Chapter One\t1.1"]);
    const reopenedSection = getDocumentSections(reopened)[0]!;
    expect(reopenedSection.pageNumbering).toMatchObject({
      chapterStyle: "heading1",
      chapterSeparator: "period",
    });
    expect(
      (reopenedSection.blocks.find(
        (block): block is EditorParagraphNode =>
          block.type === "paragraph" &&
          getParagraphText(block) === "Chapter One",
      ))?.list,
    ).toMatchObject({ kind: "ordered" });
  });
});
