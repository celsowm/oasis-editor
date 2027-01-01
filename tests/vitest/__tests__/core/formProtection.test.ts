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

const DOCUMENT_XML = (
  formProt: boolean,
): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}">
  <w:body>
    <w:p><w:r><w:t>Body</w:t></w:r></w:p>
    <w:sectPr${formProt ? "><w:formProt/></w:sectPr>" : "/>"}
  </w:body>
</w:document>`;

async function buildFormProtDocx(formProt = true): Promise<ArrayBuffer> {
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
  zip.file("word/document.xml", DOCUMENT_XML(formProt));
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

describe("form-only sections (w:formProt)", () => {
  it("imports w:formProt into the section model", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(true),
    );
    expect(document.sections![0]!.formProtected).toBe(true);
  });

  it("leaves formProtected absent when w:formProt is missing", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(false),
    );
    expect(document.sections![0]!.formProtected).toBeUndefined();
  });

  it("writes w:formProt through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(true),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain("<w:formProt/>");
  });

  it("omits w:formProt when the section has no form protection", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(false),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:formProt");
  });

  it("round-trips form protection through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(true),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    expect(reimported.sections![0]!.formProtected).toBe(true);
  });

  it("retains the original w:formProt through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildFormProtDocx(true),
    );
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("<w:formProt/>");
  });
});
