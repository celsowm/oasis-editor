import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const DOCUMENT_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:t>Body</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`;

const SETTINGS_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}"><w:zoom w:percent=\"100\"/></w:settings>`;

function buildDocx(mailMergeXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const settingsXml = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}">${mailMergeXml}<w:zoom w:percent=\"100\"/></w:settings>`;
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns="${PKG}">\n  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n  <Default Extension="xml" ContentType=\"application/xml\"/>\n  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>\n</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>\n</Relationships>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("word/settings.xml", settingsXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

function settingsXml(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/settings.xml")!.async("string"),
  );
}

describe("mail merge settings (w:mailMerge)", () => {
  it("parses mailMerge attributes on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:mailMerge w:viewMergedData="1" w:mainDocumentType="formLetters" w:dataType="records" w:checkErrors="prompt" w:destination="newDocument" w:sendMailMessage="1" w:mailSubject="Hello" w:mailAsAttachment="1" w:doNotSuppressBlankLines="1" w:updateFields="1">\n  <w:headerSource w:val="header.docx"/>\n  <w:dataSource w:val="data.docx"/>\n</w:mailMerge>',
      ),
    );
    const mm = document.settings?.mailMerge;
    expect(mm).toBeDefined();
    expect(mm?.viewMergedData).toBe(true);
    expect(mm?.mainDocumentType).toBe("formLetters");
    expect(mm?.dataType).toBe("records");
    expect(mm?.checkErrors).toBe("prompt");
    expect(mm?.destination).toBe("newDocument");
    expect(mm?.sendMailMessage).toBe(true);
    expect(mm?.mailSubject).toBe("Hello");
    expect(mm?.mailAsAttachment).toBe(true);
    expect(mm?.doNotSuppressBlankLines).toBe(true);
    expect(mm?.updateFields).toBe(true);
    expect(mm?.headerSource).toBe("header.docx");
    expect(mm?.dataSource).toBe("data.docx");
  });

  it("leaves mailMerge undefined when w:mailMerge is absent", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    expect(document.settings?.mailMerge).toBeUndefined();
  });

  it("parses individual mailMerge attributes", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:mailMerge w:viewMergedData="0" w:mainDocumentType="labels"/>',
      ),
    );
    const mm = document.settings?.mailMerge;
    expect(mm?.viewMergedData).toBe(false);
    expect(mm?.mainDocumentType).toBe("labels");
    expect(mm?.dataType).toBeUndefined();
  });

  it("writes mailMerge through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:mailMerge w:viewMergedData="1" w:mainDocumentType="formLetters" w:dataType="records" w:checkErrors="always" w:destination="printer" w:sendMailMessage="0" w:mailSubject="Test" w:mailAsAttachment="0" w:doNotSuppressBlankLines="0" w:updateFields="0">\n  <w:headerSource w:val="header.docx"/>\n  <w:dataSource w:val="data.docx"/>\n</w:mailMerge>',
      ),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain("<w:mailMerge");
    expect(xml).toContain('w:viewMergedData="1"');
    expect(xml).toContain('w:mainDocumentType="formLetters"');
    expect(xml).toContain('w:dataType="records"');
    expect(xml).toContain('w:checkErrors="always"');
    expect(xml).toContain('w:destination="printer"');
    expect(xml).toContain('w:sendMailMessage="0"');
    expect(xml).toContain('w:mailSubject="Test"');
    expect(xml).toContain('w:mailAsAttachment="0"');
    expect(xml).toContain('w:doNotSuppressBlankLines="0"');
    expect(xml).toContain('w:updateFields="0"');
    expect(xml).toContain('<w:headerSource w:val="header.docx"/>');
    expect(xml).toContain('<w:dataSource w:val="data.docx"/>');
  });

  it("omits mailMerge when not set on settings", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:mailMerge");
  });

  it("round-trips mailMerge through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:mailMerge w:viewMergedData="1" w:mainDocumentType="envelopes" w:dataType="fields" w:checkErrors="stops" w:destination="email" w:sendMailMessage="1" w:mailSubject="Invoice" w:mailAsAttachment="1" w:doNotSuppressBlankLines="1" w:updateFields="1">\n  <w:headerSource w:val="h.docx"/>\n  <w:dataSource w:val="d.docx"/>\n</w:mailMerge>',
      ),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    const mm = reimported.settings?.mailMerge;
    expect(mm?.viewMergedData).toBe(true);
    expect(mm?.mainDocumentType).toBe("envelopes");
    expect(mm?.dataType).toBe("fields");
    expect(mm?.checkErrors).toBe("stops");
    expect(mm?.destination).toBe("email");
    expect(mm?.sendMailMessage).toBe(true);
    expect(mm?.mailSubject).toBe("Invoice");
    expect(mm?.mailAsAttachment).toBe(true);
    expect(mm?.doNotSuppressBlankLines).toBe(true);
    expect(mm?.updateFields).toBe(true);
    expect(mm?.headerSource).toBe("h.docx");
    expect(mm?.dataSource).toBe("d.docx");
  });

  it("retains the original mailMerge XML through source-backed export", async () => {
    const mailMergeXml =
      '<w:mailMerge w:viewMergedData="1" w:mainDocumentType="catalog" w:checkErrors="prompt">\n  <w:dataSource w:val="source.xlsx"/>\n</w:mailMerge>';
    const source = await buildDocx(mailMergeXml);
    const document = await importDocxToEditorDocument(source);
    await attachDocxSourcePackage(document, source);
    const xml = await settingsXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain("<w:mailMerge");
    expect(xml).toContain('w:mainDocumentType="catalog"');
    expect(xml).toContain('<w:dataSource w:val="source.xlsx"/>');
  });
});
