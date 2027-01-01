import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:t>Body</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`;

const METADATA_XML =
  '<w:proofState w:spelling="dirty" w:grammar="clean"/>' +
  '<w:rsids><w:rsidRoot w:val="00A70B4C"/>' +
  '<w:rsid w:val="00A70B4C"/><w:rsid w:val="00B81C2D"/></w:rsids>' +
  '<w14:docId w14:val="1A2B3C4D"/>';

function buildDocx(
  settingsInner: string,
  options: { includeZoom?: boolean } = {},
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const zoom = options.includeZoom ? '<w:zoom w:percent="100"/>' : "";
  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="${W}" xmlns:w14="${W14}">${settingsInner}${zoom}</w:settings>`;
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="${PKG}">\n  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n  <Default Extension="xml" ContentType="application/xml"/>\n  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>\n</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>\n</Relationships>`,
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

describe("proofing and revision metadata settings", () => {
  it("parses proofState, rsids and w14:docId on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(METADATA_XML),
    );
    expect(document.settings?.proofState).toEqual({
      spelling: "dirty",
      grammar: "clean",
    });
    expect(document.settings?.rsidRoot).toBe("00A70B4C");
    expect(document.settings?.rsids).toEqual(["00A70B4C", "00B81C2D"]);
    expect(document.settings?.docId).toBe("1A2B3C4D");
  });

  it("leaves proofing and revision metadata undefined when absent", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    expect(document.settings?.proofState).toBeUndefined();
    expect(document.settings?.rsidRoot).toBeUndefined();
    expect(document.settings?.rsids).toBeUndefined();
    expect(document.settings?.docId).toBeUndefined();
  });

  it("ignores malformed proofing and revision metadata", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:proofState w:spelling="maybe" w:grammar="other"/>' +
          '<w:rsids><w:rsidRoot w:val="not-hex"/><w:rsid w:val="xyz"/></w:rsids>' +
          '<w14:docId w14:val="also-not-hex"/>',
      ),
    );
    expect(document.settings?.proofState).toBeUndefined();
    expect(document.settings?.rsidRoot).toBeUndefined();
    expect(document.settings?.rsids).toBeUndefined();
    expect(document.settings?.docId).toBeUndefined();
  });

  it("writes proofing and revision metadata through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(METADATA_XML),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain(
      '<w:proofState w:spelling="dirty" w:grammar="clean"/>',
    );
    expect(xml).toContain('<w:rsidRoot w:val="00A70B4C"/>');
    expect(xml).toContain('<w:rsid w:val="00B81C2D"/>');
    expect(xml).toContain(
      'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"',
    );
    expect(xml).toContain('<w14:docId w14:val="1A2B3C4D"/>');
  });

  it("emits settings.xml when proofing metadata is the only setting", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(METADATA_XML, { includeZoom: false }),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    expect(zip.file("word/settings.xml")).not.toBeNull();
    expect(await settingsXml(exported)).toContain(
      '<w:proofState w:spelling="dirty" w:grammar="clean"/>',
    );
  });

  it("omits proofing and revision metadata when not set", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx("", { includeZoom: true }),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:proofState");
    expect(xml).not.toContain("<w:rsids");
    expect(xml).not.toContain("w14:docId");
  });

  it("round-trips proofing and revision metadata through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(METADATA_XML),
    );
    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(document),
    );
    expect(reimported.settings?.proofState).toEqual({
      spelling: "dirty",
      grammar: "clean",
    });
    expect(reimported.settings?.rsidRoot).toBe("00A70B4C");
    expect(reimported.settings?.rsids).toEqual(["00A70B4C", "00B81C2D"]);
    expect(reimported.settings?.docId).toBe("1A2B3C4D");
  });

  it("retains original proofing and revision metadata through source-backed export", async () => {
    const bytes = await buildDocx(METADATA_XML);
    const document = await importDocxToEditorDocument(bytes);
    await attachDocxSourcePackage(document, await buildDocx(METADATA_XML));
    const xml = await settingsXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain(
      '<w:proofState w:spelling="dirty" w:grammar="clean"/>',
    );
    expect(xml).toContain('<w:rsidRoot w:val="00A70B4C"/>');
    expect(xml).toContain('<w:rsid w:val="00B81C2D"/>');
    expect(xml).toContain('<w14:docId w14:val="1A2B3C4D"/>');
  });
});
