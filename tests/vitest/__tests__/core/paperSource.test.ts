import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

function sectionPr(paperTray?: string): string {
  return paperTray
    ? `<w:sectPr><w:paperSrc w:val="${paperTray}"/></w:sectPr>`
    : "<w:sectPr/>";
}

const DOCUMENT_XML = (
  paperTray?: string,
): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}">
  <w:body>
    <w:p><w:r><w:t>Body</w:t></w:r></w:p>
    ${sectionPr(paperTray)}
  </w:body>
</w:document>`;

async function buildPaperSourceDocx(paperTray?: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${PKG}">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>
  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML(paperTray));
  zip.file(
    "word/settings.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${W}"><w:zoom w:percent="100"/></w:settings>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function documentXml(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/document.xml")!.async("string"),
  );
}

describe("paper source (w:paperSrc)", () => {
  it("imports w:paperSrc/@w:val into the section model", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx("upper"),
    );
    expect(document.sections![0]!.paperTray).toBe("upper");
  });

  it("leaves paperTray absent when w:paperSrc is missing", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx(),
    );
    expect(document.sections![0]!.paperTray).toBeUndefined();
  });

  it("writes w:paperSrc through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx("manual"),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<w:paperSrc w:val="manual"/>');
  });

  it("omits w:paperSrc when the section has no paper tray", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx(),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:paperSrc");
  });

  it("round-trips paper source through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx("envC5"),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    expect(reimported.sections![0]!.paperTray).toBe("envC5");
  });

  it("retains the original w:paperSrc through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildPaperSourceDocx("largeCapacity"),
    );
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('<w:paperSrc w:val="largeCapacity"/>');
  });
});
