import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const SETTINGS_XML = (protectionAttrs: string): string => `<?xml version="1.0" encoding="UTF-8" standalone=\"yes\"?>\n<w:settings xmlns:w="${W}">\n  <w:documentProtection ${protectionAttrs}/>\n  <w:zoom w:percent=\"100\"/>\n</w:settings>`;

function buildDocx(protectionAttrs: string): Promise<ArrayBuffer> {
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
    `<?xml version="1.0" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w="${W}">\n  <w:body>\n    <w:p><w:r><w:t>Body</w:t></w:r></w:p>\n    <w:sectPr/>\n  </w:body>\n</w:document>`,
  );
  zip.file("word/settings.xml", SETTINGS_XML(protectionAttrs));
  return zip.generateAsync({ type: "arraybuffer" });
}

function settingsXml(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/settings.xml")!.async("string"),
  );
}

describe("protection passwords (w:documentProtection password attributes)", () => {
  it("parses hash, salt, spinCount and algorithm on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        'w:edit="forms" w:enforcement="1" w:hash="abcd1234" w:salt="xyz789" w:spinCount="100000" w:cryptAlgorithmSid="28"',
      ),
    );
    const protection = document.settings?.documentProtection;
    expect(protection?.hash).toBe("abcd1234");
    expect(protection?.salt).toBe("xyz789");
    expect(protection?.spinCount).toBe(100000);
    expect(protection?.algorithm).toBe("28");
    expect(protection?.edit).toBe("forms");
    expect(protection?.enforcement).toBe(true);
  });

  it("leaves password attributes undefined when absent", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx('w:edit="readOnly" w:enforcement="1"'),
    );
    const protection = document.settings?.documentProtection;
    expect(protection?.hash).toBeUndefined();
    expect(protection?.salt).toBeUndefined();
    expect(protection?.spinCount).toBeUndefined();
    expect(protection?.algorithm).toBeUndefined();
  });

  it("writes password attributes through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        'w:edit="forms" w:enforcement="1" w:hash="abcd1234" w:salt="xyz789" w:spinCount="100000" w:cryptAlgorithmSid="28"',
      ),
    );
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<w:documentProtection');
    expect(xml).toContain('w:edit="forms"');
    expect(xml).toContain('w:enforcement="1"');
    expect(xml).toContain('w:hash="abcd1234"');
    expect(xml).toContain('w:salt="xyz789"');
    expect(xml).toContain('w:spinCount="100000"');
    expect(xml).toContain('w:cryptAlgorithmSid="28"');
  });

  it("round-trips password attributes through canonical export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        'w:edit="forms" w:enforcement="1" w:hash="abcd1234" w:salt="xyz789" w:spinCount="100000" w:cryptAlgorithmSid="28"',
      ),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const reimported = await importDocxToEditorDocument(exported);
    const protection = reimported.settings?.documentProtection;
    expect(protection?.hash).toBe("abcd1234");
    expect(protection?.salt).toBe("xyz789");
    expect(protection?.spinCount).toBe(100000);
    expect(protection?.algorithm).toBe("28");
  });

  it("retains the original protection XML through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx(
        'w:edit="forms" w:enforcement="1" w:hash="abcd1234" w:salt="xyz789" w:spinCount="100000" w:cryptAlgorithmSid="28"',
      ),
    );
    await attachDocxSourcePackage(
      document,
      await buildDocx(
        'w:edit="forms" w:enforcement="1" w:hash="abcd1234" w:salt="xyz789" w:spinCount="100000" w:cryptAlgorithmSid="28"',
      ),
    );
    const xml = await settingsXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(xml).toContain('w:hash="abcd1234"');
    expect(xml).toContain('w:salt="xyz789"');
    expect(xml).toContain('w:spinCount="100000"');
  });

  it("falls back to sourceXml when no password attributes are modeled", async () => {
    const sourceXml =
      '<w:documentProtection w:edit="readOnly" w:enforcement="1" w:cryptProviderType="rsaAES" w:hash="legacy" w:salt="legacy"/>';
    const document = await importDocxToEditorDocument(
      await buildDocx('w:edit="readOnly" w:enforcement="1"'),
    );
    // Manually set sourceXml to simulate an imported document with unmodeled attrs.
    document.settings!.documentProtection!.sourceXml = sourceXml;
    const xml = await settingsXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain(sourceXml);
  });
});
