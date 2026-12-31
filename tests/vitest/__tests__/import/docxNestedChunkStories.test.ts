import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type {
  EditorBlockNode,
  EditorParagraphNode,
} from "@/core/model.js";
import { getParagraphText } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const RELS =
  "http://schemas.openxmlformats.org/package/2006/relationships";

function documentXml(body: string): string {
  return `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body}<w:sectPr/></w:body></w:document>`;
}

function storyText(blocks: EditorBlockNode[] | undefined): string {
  return (blocks ?? [])
    .filter((block): block is EditorParagraphNode => block.type === "paragraph")
    .flatMap((block) => block.runs)
    .map((run) => run.text)
    .join("");
}

async function nestedPackage(): Promise<ArrayBuffer> {
  const nested = new JSZip();
  nested.file(
    "word/document.xml",
    documentXml(
      `<w:p><w:r><w:t>nested</w:t></w:r>` +
        `<w:r><w:footnoteReference w:id="1"/></w:r>` +
        `<w:r><w:endnoteReference w:id="1"/></w:r>` +
        `<w:commentRangeStart w:id="0"/><w:r><w:t>commented</w:t></w:r>` +
        `<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>`,
    ),
  );
  nested.file(
    "word/footnotes.xml",
    `<w:footnotes xmlns:w="${W}"><w:footnote w:id="1"><w:p><w:r><w:t>nested note</w:t></w:r></w:p></w:footnote></w:footnotes>`,
  );
  nested.file(
    "word/endnotes.xml",
    `<w:endnotes xmlns:w="${W}"><w:endnote w:id="1"><w:p><w:r><w:t>nested end</w:t></w:r></w:p></w:endnote></w:endnotes>`,
  );
  nested.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${W}"><w:comment w:id="0" w:author="Nested"><w:p><w:r><w:t>nested comment</w:t></w:r></w:p></w:comment></w:comments>`,
  );
  return nested.generateAsync({ type: "arraybuffer" });
}

async function parentPackage(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    documentXml(
      `<w:p><w:r><w:t>parent</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r></w:p>` +
        `<w:altChunk r:id="part"/>` +
        `<w:p><w:r><w:t>end</w:t></w:r></w:p>`,
    ),
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${RELS}"><Relationship Id="part" Type="${R}/aFChunk" Target="../chunks/nested.docx"/></Relationships>`,
  );
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/chunks/nested.docx" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"/></Types>`,
  );
  zip.file(
    "word/footnotes.xml",
    `<w:footnotes xmlns:w="${W}"><w:footnote w:id="1"><w:p><w:r><w:t>parent note</w:t></w:r></w:p></w:footnote></w:footnotes>`,
  );
  zip.file("chunks/nested.docx", await nestedPackage());
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("nested DOCX chunk secondary stories", () => {
  it("merges footnotes, endnotes and comments with remapped ids", async () => {
    const doc = await importDocxToEditorDocument(await parentPackage());
    const paragraphs = (doc.sections?.[0]?.blocks ?? []).filter(
      (block): block is EditorParagraphNode => block.type === "paragraph",
    );
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs.map(getParagraphText)).toEqual([
      "parent1",
      "nested21commented",
      "end",
    ]);
    const parentRef = paragraphs[0]!.runs.find(
      (run) => run.kind === "footnoteReference",
    );
    const nestedRef = paragraphs[1]!.runs.find(
      (run) => run.kind === "footnoteReference",
    );
    expect(parentRef?.kind).toBe("footnoteReference");
    expect(nestedRef?.kind).toBe("footnoteReference");
    if (
      parentRef?.kind === "footnoteReference" &&
      nestedRef?.kind === "footnoteReference"
    ) {
      expect(parentRef.footnoteReference.footnoteId).not.toBe(
        nestedRef.footnoteReference.footnoteId,
      );
      expect(
        storyText(
          doc.footnotes?.items[parentRef.footnoteReference.footnoteId]?.blocks,
        ),
      ).toBe("parent note");
      expect(
        storyText(
          doc.footnotes?.items[nestedRef.footnoteReference.footnoteId]?.blocks,
        ),
      ).toBe("nested note");
    }
    expect(Object.keys(doc.footnotes?.items ?? {})).toHaveLength(2);

    const endRef = paragraphs[1]!.runs.find(
      (run) => run.kind === "endnoteReference",
    );
    expect(endRef?.kind).toBe("endnoteReference");
    if (endRef?.kind === "endnoteReference") {
      expect(
        storyText(doc.endnotes?.items[endRef.endnoteReference.endnoteId]?.blocks),
      ).toBe("nested end");
    }
    expect(Object.keys(doc.endnotes?.items ?? {})).toHaveLength(1);

    const comments = Object.values(doc.comments?.items ?? {});
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({ author: "Nested", text: "nested comment" });
    expect(comments[0]!.start?.paragraphId).toBe(paragraphs[1]!.id);
    expect(comments[0]!.end?.paragraphId).toBe(paragraphs[1]!.id);

    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(Object.keys(reopened.footnotes?.items ?? {})).toHaveLength(2);
    expect(Object.keys(reopened.endnotes?.items ?? {})).toHaveLength(1);
    expect(Object.values(reopened.comments?.items ?? {})).toHaveLength(1);
  });
});
