import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const DOCUMENT_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:t>Body</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`;

const SETTINGS_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}"><w:zoom w:percent=\"100\"/></w:settings>`;

function buildDocx(cscXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const settingsXml = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}">${cscXml}<w:zoom w:percent=\"100\"/></w:settings>`;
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

describe("character spacing control (w:characterSpacingControl)", () => {
  it("parses characterSpacingControl on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:characterSpacingControl w:val="compressPunctuation"/>'),
    );
    expect(document.settings?.characterSpacingControl).toBe("compressPunctuation");
  });

  it("leaves characterSpacingControl undefined when absent", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    expect(document.settings?.characterSpacingControl).toBeUndefined();
  });

  it("writes characterSpacingControl through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:characterSpacingControl w:val="doNotCompress"/>'),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<w:characterSpacingControl');
    expect(xml).toContain('w:val="doNotCompress"');
  });

  it("omits characterSpacingControl when not set", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:characterSpacingControl");
  });

  it("round-trips characterSpacingControl through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:characterSpacingControl w:val="compressPunctuationAndJapaneseKana"/>'),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    expect(reimported.settings?.characterSpacingControl).toBe("compressPunctuationAndJapaneseKana");
  });

  it("retains the original characterSpacingControl through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:characterSpacingControl w:val="compressPunctuation"/>'),
    );
    await attachDocxSourcePackage(
      document,
      await buildDocx('<w:characterSpacingControl w:val="compressPunctuation"/>'),
    );
    const xml = await settingsXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain('<w:characterSpacingControl');
    expect(xml).toContain('w:val="compressPunctuation"');
  });
});
