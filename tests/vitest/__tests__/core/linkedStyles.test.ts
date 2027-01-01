import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseImportedStyles } from "@/import/docx/stylesXml.js";
import { buildStylesXml } from "@/export/docx/stylesXml.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
  <w:docDefaults><w:pPrDefault><w:pPr/></w:pPrDefault><w:rPrDefault><w:rPr/></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:styleId="BodyText" w:default="1"><w:name w:val="Body Text"/><w:link w:val="BodyTextChar"/></w:style>
  <w:style w:type="character" w:styleId="BodyTextChar"><w:name w:val="Body Text Char"/><w:link w:val="BodyText"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Heading 1"/><w:link w:val="Heading1Char"/></w:style>
  <w:style w:type="character" w:styleId="Heading1Char"><w:name w:val="Heading 1 Char"/></w:style>
</w:styles>`;

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="BodyText"/></w:pPr><w:r><w:t>Body text</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:rStyle w:val="Heading1Char"/></w:rPr><w:t>Heading</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

async function buildLinkedStylesDocx(
  stylesXml = STYLES_XML,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${PKG}">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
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
  <Relationship Id="rIdStyles" Type="${RT}styles" Target="styles.xml"/>
  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("word/styles.xml", stylesXml);
  zip.file(
    "word/settings.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${W}"><w:zoom w:percent="100"/></w:settings>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function stylesPart(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("word/styles.xml")!.async("string"),
  );
}

describe("linked paragraph and character styles (w:link)", () => {
  it("imports w:link style links into the named-style registry", async () => {
    const document = await importDocxToEditorDocument(
      await buildLinkedStylesDocx(),
    );
    const styles = document.styles!;
    expect(styles.BodyText.linkedStyle).toBe("BodyTextChar");
    expect(styles.BodyTextChar.linkedStyle).toBe("BodyText");
    expect(styles.Heading1.linkedStyle).toBe("Heading1Char");
    // A style without a link keeps the field absent.
    expect(styles.Heading1Char.linkedStyle).toBeUndefined();
  });

  it("parses and re-emits w:link at the styles.xml level", () => {
    const styles = parseImportedStyles(STYLES_XML, {
      fonts: {},
      colors: {},
    })!;
    expect(styles.BodyText.linkedStyle).toBe("BodyTextChar");
    expect(styles.BodyTextChar.linkedStyle).toBe("BodyText");

    const exported = buildStylesXml(styles);
    expect(exported).toContain('<w:link w:val="BodyTextChar"/>');
    expect(exported).toContain('<w:link w:val="BodyText"/>');
    expect(exported).toContain('<w:link w:val="Heading1Char"/>');
    expect(exported).not.toContain('<w:link w:val="Heading1Char"/>'.repeat(2));

    const reimported = parseImportedStyles(exported, {
      fonts: {},
      colors: {},
    })!;
    expect(reimported.BodyText.linkedStyle).toBe("BodyTextChar");
    expect(reimported.Heading1Char.linkedStyle).toBeUndefined();
  });

  it("writes w:link through canonical DOCX export and round-trips it", async () => {
    const document = await importDocxToEditorDocument(
      await buildLinkedStylesDocx(),
    );
    const canonical = await exportEditorDocumentToDocx(document);
    const stylesXml = await stylesPart(canonical);
    expect(stylesXml).toContain('<w:link w:val="BodyTextChar"/>');
    expect(stylesXml).toContain('<w:link w:val="Heading1Char"/>');

    const reimported = await importDocxToEditorDocument(
      await (
        await JSZip.loadAsync(canonical)
      ).generateAsync({
        type: "arraybuffer",
      }),
    );
    expect(reimported.styles!.BodyText.linkedStyle).toBe("BodyTextChar");
    expect(reimported.styles!.BodyTextChar.linkedStyle).toBe("BodyText");
    expect(reimported.styles!.Heading1.linkedStyle).toBe("Heading1Char");
  });

  it("retains imported style links through source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildLinkedStylesDocx(),
    );
    const stylesXml = await stylesPart(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(stylesXml).toContain('<w:link w:val="BodyTextChar"/>');
    expect(stylesXml).toContain('<w:link w:val="Heading1Char"/>');
  });

  it("applies linkedStyle edits in source-backed export", async () => {
    const document = await importDocxToEditorDocument(
      await buildLinkedStylesDocx(),
    );
    const state = createEditorStateFromDocument(document);
    const nextStyles = { ...state.document.styles };
    // Re-point BodyText's link: the old link value must disappear and the new
    // one must win over the source markup.
    nextStyles.BodyText = {
      ...nextStyles.BodyText!,
      linkedStyle: "Heading1Char",
    };
    const edited = {
      ...state,
      document: { ...state.document, styles: nextStyles },
    };

    const stylesXml = await stylesPart(
      await exportEditorDocumentToDocxPreservingSource(edited.document),
    );
    expect(stylesXml).not.toContain('<w:link w:val="BodyTextChar"/>');
    expect(stylesXml).toContain('<w:link w:val="BodyText"/>');
    expect(stylesXml.match(/<w:link w:val="Heading1Char"\/?>/g)).toHaveLength(
      2,
    );
  });
});
