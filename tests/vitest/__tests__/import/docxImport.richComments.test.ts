import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { EditorParagraphNode } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";

async function buildRichCommentDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:commentRangeStart w:id="4"/><w:r><w:t>Target</w:t></w:r><w:commentRangeEnd w:id="4"/><w:r><w:commentReference w:id="4"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${W}" xmlns:w14="${W14}" xmlns:r="${R}"><w:comment w:id="4" w:author="Rich"><w:p w14:paraId="ABCDEF01"><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r></w:p><w:p><w:hyperlink r:id="rIdWeb"><w:r><w:rPr><w:i/></w:rPr><w:t>Link</w:t></w:r></w:hyperlink></w:p></w:comment></w:comments>`,
  );
  zip.file(
    "word/_rels/comments.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdWeb" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/rich" TargetMode="External"/></Relationships>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function onlyComment(
  document: Awaited<ReturnType<typeof importDocxToEditorDocument>>,
) {
  const registry = document.comments!;
  return registry.items[registry.order[0]!]!;
}

async function buildSourceBackedRichCommentDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:commentRangeStart w:id="4"/><w:r><w:t>Target</w:t></w:r><w:commentRangeEnd w:id="4"/><w:r><w:commentReference w:id="4"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${W}" xmlns:w14="${W14}" xmlns:r="${R}"><w:comment w:id="4" w:author="Rich"><w:p w14:paraId="ABCDEF01"><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r></w:p><w:p><w:hyperlink r:id="rIdWeb"><w:r><w:t>Link</w:t></w:r></w:hyperlink></w:p></w:comment></w:comments>`,
  );
  zip.file(
    "word/_rels/comments.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdWeb" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/rich" TargetMode="External"/></Relationships>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX rich comment bodies", () => {
  it("imports comment paragraphs through the normal block/run pipeline", async () => {
    const document = await importDocxToEditorDocument(
      await buildRichCommentDocx(),
    );
    const comment = onlyComment(document);
    expect(comment.text).toBe("Bold\nLink");
    expect(comment.blocks).toHaveLength(2);
    const first = comment.blocks![0] as EditorParagraphNode;
    const second = comment.blocks![1] as EditorParagraphNode;
    expect(first.runs[0]!.styles?.bold).toBe(true);
    expect(second.runs[0]!.styles?.italic).toBe(true);
    expect(second.runs[0]!.styles?.link).toBe("https://example.com/rich");
  });

  it("exports rich paragraphs with comments-part relationships and reimports them", async () => {
    const document = await importDocxToEditorDocument(
      await buildRichCommentDocx(),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/comments.xml")?.async("string")) ?? "";
    const rels =
      (await zip.file("word/_rels/comments.xml.rels")?.async("string")) ?? "";

    expect((xml.match(/<w:p\b/g) ?? []).length).toBe(2);
    expect(xml).toContain("<w:b/>");
    expect(xml).toContain("<w:i/>");
    expect(xml).toContain('<w:hyperlink r:id="rIdLink1">');
    expect(xml).toContain('w14:paraId="40000000"');
    expect(rels).toContain('Target="https://example.com/rich"');

    const reimported = await importDocxToEditorDocument(exported);
    const comment = onlyComment(reimported);
    expect(comment.text).toBe("Bold\nLink");
    expect(comment.blocks).toHaveLength(2);
    expect(
      (comment.blocks![1] as EditorParagraphNode).runs[0]!.styles?.link,
    ).toBe("https://example.com/rich");
  });

  it("keeps rich bodies and their comment-part relationships on source-backed export", async () => {
    const buffer = await buildSourceBackedRichCommentDocx();
    const document = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(document, buffer);
    const exported = await exportEditorDocumentToDocxPreservingSource(document);
    const zip = await JSZip.loadAsync(exported);
    const rels =
      (await zip.file("word/_rels/comments.xml.rels")?.async("string")) ?? "";
    expect(rels).toContain('Target="https://example.com/rich"');

    const reimported = await importDocxToEditorDocument(exported);
    const comment = onlyComment(reimported);
    expect(comment.text).toBe("Bold\nLink");
    expect(comment.blocks).toHaveLength(2);
    expect((comment.blocks![0] as EditorParagraphNode).runs[0]!.styles?.bold).toBe(
      true,
    );
    expect(
      (comment.blocks![1] as EditorParagraphNode).runs[0]!.styles?.link,
    ).toBe("https://example.com/rich");
  });

  it("anchors a rich comment in a header story and round-trips it", async () => {
    const zip = new JSZip();
    const headerXml =
      `<w:hdr xmlns:w="${W}"><w:p><w:commentRangeStart w:id="4"/>` +
      `<w:r><w:t>Header target</w:t></w:r><w:commentRangeEnd w:id="4"/>` +
      `<w:r><w:commentReference w:id="4"/></w:r></w:p></w:hdr>`;
    zip.file(
      "[Content_Types].xml",
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/></Types>`,
    );
    zip.file(
      "_rels/.rels",
      `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${PKG}"><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>`,
    );
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/></w:sectPr></w:body></w:document>`,
    );
    zip.file("word/header1.xml", headerXml);
    zip.file(
      "word/comments.xml",
      `<w:comments xmlns:w="${W}" xmlns:r="${R}"><w:comment w:id="4" w:author="Header"><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Header note</w:t></w:r></w:p></w:comment></w:comments>`,
    );

    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const document = await importDocxToEditorDocument(buffer);
    const comment = onlyComment(document);
    expect(comment.text).toBe("Header note");
    expect(comment.blocks).toHaveLength(1);
    expect(comment.start?.paragraphId).not.toBe(
      document.sections![0]!.blocks[0]!.id,
    );

    const exported = await exportEditorDocumentToDocx(document);
    const output = await JSZip.loadAsync(exported);
    expect(await output.file("word/header1.xml")?.async("string")).toContain(
      "commentRangeStart",
    );
    const reimported = await importDocxToEditorDocument(exported);
    const again = onlyComment(reimported);
    expect(again.text).toBe("Header note");
    expect(again.blocks).toHaveLength(1);
    expect(
      (again.blocks![0] as EditorParagraphNode).runs[0]!.styles?.bold,
    ).toBe(true);
  });

  it("falls back to canonical plain text when the compatibility projection is edited", async () => {
    const document = await importDocxToEditorDocument(
      await buildRichCommentDocx(),
    );
    onlyComment(document).text = "Edited body";
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/comments.xml")?.async("string")) ?? "";
    expect(xml).toContain("Edited body");
    expect(xml).not.toContain("<w:b/>");
    expect(xml).not.toContain("<w:hyperlink");
    expect(zip.file("word/_rels/comments.xml.rels")).toBeNull();
  });
});
