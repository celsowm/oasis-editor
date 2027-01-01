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

function buildDocx(
  latentStylesXml: string,
  extraParts: Record<string, string> = {},
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const stylesXml = `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:styles xmlns:w="${W}">${latentStylesXml}</w:styles>`;
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Types xmlns="${PKG}">\n  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n  <Default Extension="xml" ContentType=\"application/xml\"/>\n  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>\n  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>\n</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships xmlns="${PKG}">\n  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>\n  <Relationship Id="rIdStyles" Type="${RT}styles" Target="styles.xml"/>\n  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>\n</Relationships>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("word/styles.xml", stylesXml);
  zip.file("word/settings.xml", SETTINGS_XML);
  for (const [path, xml] of Object.entries(extraParts)) {
    zip.file(path, xml);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

function stylesXml(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/styles.xml")!.async("string"),
  );
}

describe("latent styles (w:latentStyles)", () => {
  it("parses latent styles defaults and exceptions on import", async () => {
    const latentStylesXml = `<w:latentStyles w:defaultState="0" w:defUIPriority="99" w:defSemiHidden="1" w:defUnhideWhenUsed="0" w:defQFormat="1" w:count="200" w:defLockedState="0">\n  <w:lsdException w:name="Heading 1" w:locked="0" w:priority="9" w:semiHidden="0" w:unhideWhenUsed="1" w:qFormat="1"/>\n  <w:lsdException w:name="Normal (Web)" w:semiHidden="1" w:qFormat="0"/>\n</w:latentStyles>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(latentStylesXml),
    );
    const ls = document.latentStyles;
    expect(ls).toBeDefined();
    expect(ls?.defaultState).toBe(false);
    expect(ls?.defUIPriority).toBe(99);
    expect(ls?.defSemiHidden).toBe(true);
    expect(ls?.defUnhideWhenUsed).toBe(false);
    expect(ls?.defQFormat).toBe(true);
    expect(ls?.count).toBe(200);
    expect(ls?.defLockedState).toBe(false);
    expect(ls?.exceptions).toHaveLength(2);
    expect(ls?.exceptions?.[0]).toMatchObject({
      name: "Heading 1",
      locked: false,
      priority: 9,
      semiHidden: false,
      unhideWhenUsed: true,
      qFormat: true,
    });
    expect(ls?.exceptions?.[1]).toMatchObject({
      name: "Normal (Web)",
      semiHidden: true,
      qFormat: false,
    });
  });

  it("leaves latentStyles undefined when w:latentStyles is absent", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    expect(document.latentStyles).toBeUndefined();
  });

  it("parses partial latent styles attributes", async () => {
    const latentStylesXml = `<w:latentStyles w:defaultState="1" w:count="50"/>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(latentStylesXml),
    );
    const ls = document.latentStyles;
    expect(ls?.defaultState).toBe(true);
    expect(ls?.count).toBe(50);
    expect(ls?.defUIPriority).toBeUndefined();
    expect(ls?.exceptions).toBeUndefined();
  });

  it("writes latent styles through canonical DOCX export", async () => {
    const latentStylesXml = `<w:latentStyles w:defaultState="1" w:defUIPriority="99" w:defSemiHidden="0" w:count="100">\n  <w:lsdException w:name="Heading 1" w:priority="9" w:qFormat="1"/>\n</w:latentStyles>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(latentStylesXml),
    );
    const xml = await stylesXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain("<w:latentStyles");
    expect(xml).toContain('w:defaultState="1"');
    expect(xml).toContain('w:defUIPriority="99"');
    expect(xml).toContain('w:defSemiHidden="0"');
    expect(xml).toContain('w:count="100"');
    expect(xml).toContain("<w:lsdException");
    expect(xml).toContain('w:name="Heading 1"');
    expect(xml).toContain('w:priority="9"');
    expect(xml).toContain('w:qFormat="1"');
  });

  it("omits latent styles when not set on the document", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    const xml = await stylesXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:latentStyles");
  });

  it("round-trips latent styles through canonical export and re-import", async () => {
    const latentStylesXml = `<w:latentStyles w:defaultState="0" w:defUIPriority="99" w:defSemiHidden="1" w:defUnhideWhenUsed="0" w:defQFormat="1" w:count="200" w:defLockedState="1">\n  <w:lsdException w:name="Heading 1" w:locked="0" w:priority="9" w:semiHidden="0" w:unhideWhenUsed="1" w:qFormat="1"/>\n</w:latentStyles>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(latentStylesXml),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    const ls = reimported.latentStyles;
    expect(ls?.defaultState).toBe(false);
    expect(ls?.defUIPriority).toBe(99);
    expect(ls?.defSemiHidden).toBe(true);
    expect(ls?.defUnhideWhenUsed).toBe(false);
    expect(ls?.defQFormat).toBe(true);
    expect(ls?.count).toBe(200);
    expect(ls?.defLockedState).toBe(true);
    expect(ls?.exceptions).toHaveLength(1);
    expect(ls?.exceptions?.[0]?.name).toBe("Heading 1");
    expect(ls?.exceptions?.[0]?.locked).toBe(false);
    expect(ls?.exceptions?.[0]?.priority).toBe(9);
    expect(ls?.exceptions?.[0]?.semiHidden).toBe(false);
    expect(ls?.exceptions?.[0]?.unhideWhenUsed).toBe(true);
    expect(ls?.exceptions?.[0]?.qFormat).toBe(true);
  });

  it("retains the original latent styles through source-backed export", async () => {
    const latentStylesXml = `<w:latentStyles w:defaultState="1" w:count="150">\n  <w:lsdException w:name="Heading 2" w:priority="19" w:semiHidden="1"/>\n</w:latentStyles>`;
    const source = await buildDocx(latentStylesXml);
    const document = await importDocxToEditorDocument(source);
    await attachDocxSourcePackage(document, source);
    const xml = await stylesXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain("<w:latentStyles");
    expect(xml).toContain('w:defaultState="1"');
    expect(xml).toContain('w:count="150"');
    expect(xml).toContain('w:name="Heading 2"');
    expect(xml).toContain('w:priority="19"');
    expect(xml).toContain('w:semiHidden="1"');
  });
});
