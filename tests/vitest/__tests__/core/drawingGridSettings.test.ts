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

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:t>Body</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`;

function buildDocx(
  settingsInner: string,
  options: { includeZoom?: boolean } = {},
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const zoom = options.includeZoom ? '<w:zoom w:percent="100"/>' : "";
  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="${W}">${settingsInner}${zoom}</w:settings>`;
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

describe("drawing grid settings", () => {
  it("parses horizontal and vertical grid spacing in points on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:drawingGridHorizontalSpacing w:val="360"/><w:drawingGridVerticalSpacing w:val="600"/>',
      ),
    );
    expect(document.settings?.drawingGridHorizontalSpacing).toBe(18);
    expect(document.settings?.drawingGridVerticalSpacing).toBe(30);
  });

  it("leaves drawing grid spacing undefined when absent", async () => {
    const document = await importDocxToEditorDocument(await buildDocx(""));
    expect(document.settings?.drawingGridHorizontalSpacing).toBeUndefined();
    expect(document.settings?.drawingGridVerticalSpacing).toBeUndefined();
  });

  it("ignores malformed or negative drawing grid spacing", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:drawingGridHorizontalSpacing w:val="-20"/><w:drawingGridVerticalSpacing w:val="abc"/>',
      ),
    );
    expect(document.settings?.drawingGridHorizontalSpacing).toBeUndefined();
    expect(document.settings?.drawingGridVerticalSpacing).toBeUndefined();
  });

  it("writes drawing grid spacing in twips through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:drawingGridHorizontalSpacing w:val="360"/><w:drawingGridVerticalSpacing w:val="600"/>',
      ),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<w:drawingGridHorizontalSpacing w:val="360"/>');
    expect(xml).toContain('<w:drawingGridVerticalSpacing w:val="600"/>');
  });

  it("emits settings.xml when drawing grid spacing is the only setting", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('<w:drawingGridHorizontalSpacing w:val="360"/>', {
        includeZoom: false,
      }),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    expect(zip.file("word/settings.xml")).not.toBeNull();
    expect(await settingsXml(exported)).toContain(
      '<w:drawingGridHorizontalSpacing w:val="360"/>',
    );
  });

  it("omits drawing grid spacing when not set", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx("", { includeZoom: true }),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).not.toContain("<w:drawingGridHorizontalSpacing");
    expect(xml).not.toContain("<w:drawingGridVerticalSpacing");
  });

  it("round-trips drawing grid spacing through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        '<w:drawingGridHorizontalSpacing w:val="360"/><w:drawingGridVerticalSpacing w:val="600"/>',
      ),
    );
    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(document),
    );
    expect(reimported.settings?.drawingGridHorizontalSpacing).toBe(18);
    expect(reimported.settings?.drawingGridVerticalSpacing).toBe(30);
  });

  it("retains original drawing grid spacing through source-backed export", async () => {
    const bytes = await buildDocx(
      '<w:drawingGridHorizontalSpacing w:val="360"/><w:drawingGridVerticalSpacing w:val="600"/>',
    );
    const document = await importDocxToEditorDocument(bytes);
    await attachDocxSourcePackage(
      document,
      await buildDocx(
        '<w:drawingGridHorizontalSpacing w:val="360"/><w:drawingGridVerticalSpacing w:val="600"/>',
      ),
    );
    const xml = await settingsXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain('<w:drawingGridHorizontalSpacing w:val="360"/>');
    expect(xml).toContain('<w:drawingGridVerticalSpacing w:val="600"/>');
  });
});
