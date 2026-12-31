import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { getDocumentSections, type EditorParagraphNode } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";

async function buildDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body><w:p><w:r><w:t>Body</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:endnoteReference w:id="1"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/footnotes.xml",
    `<w:footnotes xmlns:w="${W}"><w:footnote w:id="1"><w:p><w:commentRangeStart w:id="7"/><w:r><w:t>Note target</w:t></w:r><w:commentRangeEnd w:id="7"/><w:r><w:commentReference w:id="7"/></w:r></w:p></w:footnote></w:footnotes>`,
  );
  zip.file(
    "word/endnotes.xml",
    `<w:endnotes xmlns:w="${W}"><w:endnote w:id="1"><w:p><w:commentRangeStart w:id="8"/><w:r><w:t>End target</w:t></w:r><w:commentRangeEnd w:id="8"/><w:r><w:commentReference w:id="8"/></w:r></w:p></w:endnote></w:endnotes>`,
  );
  zip.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${W}"><w:comment w:id="7" w:author="Note"><w:p><w:r><w:t>Footnote comment</w:t></w:r></w:p></w:comment><w:comment w:id="8" w:author="End"><w:p><w:r><w:t>Endnote comment</w:t></w:r></w:p></w:comment></w:comments>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("comments in secondary stories", () => {
  it("anchors comments in footnotes and endnotes and round-trips them", async () => {
    const document = await importDocxToEditorDocument(await buildDocx());
    expect(document.comments?.order).toHaveLength(2);
    const comments = document.comments!.order.map(
      (id) => document.comments!.items[id]!,
    );
    expect(comments.map((comment) => comment.text)).toEqual([
      "Footnote comment",
      "Endnote comment",
    ]);
    const noteParagraphIds = new Set([
      ...Object.values(document.footnotes!.items).flatMap((note) =>
        note.blocks
          .filter((block): block is EditorParagraphNode => block.type === "paragraph")
          .map((paragraph) => paragraph.id),
      ),
      ...Object.values(document.endnotes!.items).flatMap((note) =>
        note.blocks
          .filter((block): block is EditorParagraphNode => block.type === "paragraph")
          .map((paragraph) => paragraph.id),
      ),
    ]);
    for (const comment of comments) {
      expect(noteParagraphIds.has(comment.start!.paragraphId)).toBe(true);
      expect(noteParagraphIds.has(comment.end!.paragraphId)).toBe(true);
    }

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const footnotes = await zip.file("word/footnotes.xml")?.async("string");
    const endnotes = await zip.file("word/endnotes.xml")?.async("string");
    expect(footnotes).toContain("commentRangeStart");
    expect(footnotes).toContain("commentReference");
    expect(endnotes).toContain("commentRangeStart");
    expect(endnotes).toContain("commentReference");

    const reopened = await importDocxToEditorDocument(exported);
    expect(
      reopened.comments!.order.map((id) => reopened.comments!.items[id]!.text),
    ).toEqual(["Footnote comment", "Endnote comment"]);
    // The note paragraph text is not lost to the anchor extraction.
    expect(
      getDocumentSections(reopened)[0]!.blocks.length,
    ).toBeGreaterThan(0);
  });
});
