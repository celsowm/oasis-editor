import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const DOCUMENT_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:rPr><w:eastAsianLayout w:combine="1" w:combineBrackets="()" w:vert="1" w:vertCompress="1"/></w:rPr><w:t>Text</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`;

const SETTINGS_XML = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}"><w:zoom w:percent=\"100\"/></w:settings>`;

function buildDocx(eastAsianLayoutXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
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
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:rPr>${eastAsianLayoutXml}</w:rPr><w:t>Text</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`,
  );
  zip.file("word/settings.xml", SETTINGS_XML);
  return zip.generateAsync({ type: "arraybuffer" });
}

function documentXml(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/document.xml")!.async("string"),
  );
}

describe("East Asian combined text (w:eastAsianLayout)", () => {
  it("parses eastAsianLayout attributes into the run style model", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:eastAsianLayout w:combine="1" w:combineBrackets="()" w:vert="1" w:vertCompress="1"/>',
      ),
    );
    const run = document.sections![0]!.blocks![0] as any;
    const r = run.runs[0];
    expect(r.styles?.eastAsianLayout).toEqual({
      combine: true,
      combineBrackets: "()",
      vert: true,
      vertCompress: true,
    });
  });

  it("leaves eastAsianLayout undefined when absent", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(""),
    );
    const run = document.sections![0]!.blocks![0] as any;
    expect(run.runs[0].styles?.eastAsianLayout).toBeUndefined();
  });

  it("parses individual eastAsianLayout attributes", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:eastAsianLayout w:combine="0" w:vertCompress="1"/>'),
    );
    const run = document.sections![0]!.blocks![0] as any;
    expect(run.runs[0].styles?.eastAsianLayout).toEqual({
      combine: false,
      vertCompress: true,
    });
  });

  it("writes eastAsianLayout through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:eastAsianLayout w:combine="1" w:combineBrackets="()" w:vert="1" w:vertCompress="1"/>',
      ),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<w:eastAsianLayout');
    expect(xml).toContain('w:combine="1"');
    expect(xml).toContain('w:combineBrackets="()"');
    expect(xml).toContain('w:vert="1"');
    expect(xml).toContain('w:vertCompress="1"');
  });

  it("omits eastAsianLayout when not set on the run style", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(""),
    );
    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:eastAsianLayout");
  });

  it("round-trips eastAsianLayout through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:eastAsianLayout w:combine="1" w:combineBrackets="[]" w:vert="0" w:vertCompress="0"/>',
      ),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    const run = reimported.sections![0]!.blocks![0] as any;
    expect(run.runs[0].styles?.eastAsianLayout).toEqual({
      combine: true,
      combineBrackets: "[]",
      vert: false,
      vertCompress: false,
    });
  });

  it("retains the original eastAsianLayout through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:eastAsianLayout w:combine="1" w:combineBrackets="{}" w:vert="1" w:vertCompress="1"/>',
      ),
    );
    await attachDocxSourcePackage(
      document,
      await buildDocx(
        '<w:eastAsianLayout w:combine="1" w:combineBrackets="{}" w:vert="1" w:vertCompress="1"/>',
      ),
    );
    const xml = await documentXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain('<w:eastAsianLayout');
    expect(xml).toContain('w:combineBrackets="{}"');
  });
});
