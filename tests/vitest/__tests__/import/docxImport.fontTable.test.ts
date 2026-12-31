import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { parseFontTable } from "@/import/docx/fontTable.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { resolveMetricCompatibleFamily } from "@/export/pdf/fonts/officeFontAssets.js";
import {
  readFontAssetSync,
  readOriginalFontAsset,
} from "@/export/pdf/fonts/officeFontAssets.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";

const FONT_TABLE_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Calibri">
    <w:altName w:val="Carlito"/>
    <w:panose1 w:val="020F0502020204030204"/>
    <w:charset w:val="00"/>
    <w:family w:val="swiss"/>
    <w:pitch w:val="variable"/>
    <w:sig w:usb0="E4002EFF" w:usb1="C000247B" w:usb2="00000009" w:usb3="00000000" w:csb0="000001FF" w:csb1="00000000"/>
  </w:font>
  <w:font w:name="Custom Display">
    <w:altName w:val="Arial"/>
    <w:family w:val="decorative"/>
  </w:font>
</w:fonts>`;

async function importWithFontTable(
  fontTableXml: string | null,
  runProperties = "",
  fontBytes?: Uint8Array,
) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r>${runProperties}<w:t>Body</w:t></w:r></w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
  );
  if (fontTableXml !== null) {
    zip.file("word/fontTable.xml", fontTableXml);
  }
  if (fontBytes) {
    zip.file("word/fonts/face.ttf", fontBytes);
    zip.file(
      "word/_rels/fontTable.xml.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/face.ttf"/>
    </Relationships>`,
    );
  }
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

describe("parseFontTable", () => {
  it("uses actual embedded faces for layout and PDF and preserves them in DOCX", async () => {
    const table = `<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <w:font w:name="Open Sans"><w:family w:val="swiss"/><w:embedRegular r:id="rId1"/></w:font>
    </w:fonts>`;
    const run = '<w:rPr><w:rFonts w:ascii="Open Sans"/></w:rPr>';
    const data = readFontAssetSync("Arimo-Regular.woff2")!;
    const document = await importWithFontTable(table, run, data);
    const family =
      getDocumentParagraphs(document)[0]!.runs[0]!.styles?.fontFamily;
    const alias = document.fontTable?.[0]?.embedded?.alias;
    expect(alias).toBeTruthy();
    expect(resolveMetricCompatibleFamily(family)).toBe(alias);
    const registry = new PdfFontRegistry();
    registry.registerEmbeddedFonts(document.fontTable);
    expect(registry.resolveFontFace({ fontFamily: family }).family).toBe(alias);
    const plain = await importWithFontTable(table, run);
    const height = (doc: typeof document) =>
      projectDocumentLayout(doc).pages[0]!.blocks[0]!.layout!.lines[0]!.height;
    expect(height(document)).not.toBeCloseTo(height(plain));
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    expect(await zip.file("word/document.xml")!.async("string")).toContain(
      'w:ascii="Open Sans"',
    );
    const reopened = await importDocxToEditorDocument(exported);
    expect(height(reopened)).toBeCloseTo(height(document));
    expect(reopened.fontTable?.[0]?.embedded?.faces.regular?.data).toEqual(
      document.fontTable?.[0]?.embedded?.faces.regular?.data,
    );
  });

  it("decodes WOFF2 embedded faces and preserves all four variants", async () => {
    const woff2 = readOriginalFontAsset("Arimo-Regular.woff2")!;
    const table = `<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <w:font w:name="Woff Family">
        <w:embedRegular r:id="rId1"/>
        <w:embedBold r:id="rId2"/>
        <w:embedItalic r:id="rId3"/>
        <w:embedBoldItalic r:id="rId4"/>
      </w:font>
    </w:fonts>`;
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:rFonts w:ascii="Woff Family"/></w:rPr><w:t>Body</w:t></w:r></w:p>
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>
  </w:body>
</w:document>`,
    );
    zip.file("word/fontTable.xml", table);
    for (let index = 1; index <= 4; index += 1) {
      zip.file(`word/fonts/font${index}.woff2`, woff2);
    }
    zip.file(
      "word/_rels/fontTable.xml.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[1, 2, 3, 4]
        .map(
          (index) =>
            `<Relationship Id="rId${index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font${index}.woff2"/>`,
        )
        .join("")}</Relationships>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const font = document.fontTable?.[0];
    expect(font?.embedded?.faces.regular?.format).toBe("woff2");
    expect(Object.keys(font?.embedded?.faces ?? {}).sort()).toEqual([
      "bold",
      "bolditalic",
      "italic",
      "regular",
    ]);
    const alias = font!.embedded!.alias;
    const family =
      getDocumentParagraphs(document)[0]!.runs[0]!.styles?.fontFamily;
    expect(resolveMetricCompatibleFamily(family)).toBe(alias);
    const registry = new PdfFontRegistry();
    registry.registerEmbeddedFonts(document.fontTable);
    for (const [bold, italic] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ] as const) {
      const face = registry.resolveFontFace({
        fontFamily: family,
        bold,
        italic,
      });
      expect(face.family).toBe(alias);
      expect(face.bold).toBe(bold);
      expect(face.italic).toBe(italic);
    }
    const exported = await exportEditorDocumentToDocx(document);
    const outZip = await JSZip.loadAsync(exported);
    expect(outZip.file("word/fonts/font1.woff2")).not.toBeNull();
    expect(await outZip.file("word/fontTable.xml")!.async("string")).toContain(
      'w:embedBoldItalic r:id="rId4"',
    );
    expect(
      await outZip.file("[Content_Types].xml")!.async("string"),
    ).toContain('Extension="woff2"');
    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.fontTable?.[0]?.embedded?.faces.bolditalic?.format).toBe(
      "woff2",
    );
  });

  it("returns undefined for an absent or empty table", () => {
    expect(parseFontTable(null)).toBeUndefined();
    expect(
      parseFontTable(
        `<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"></w:fonts>`,
      ),
    ).toBeUndefined();
  });

  it("parses each font's substitution metadata", () => {
    const fonts = parseFontTable(FONT_TABLE_XML)!;
    expect(fonts).toHaveLength(2);
    expect(fonts[0]).toEqual({
      name: "Calibri",
      altName: "Carlito",
      family: "swiss",
      pitch: "variable",
      charset: "00",
      panose1: "020F0502020204030204",
      sig: {
        usb0: "E4002EFF",
        usb1: "C000247B",
        usb2: "00000009",
        usb3: "00000000",
        csb0: "000001FF",
        csb1: "00000000",
      },
    });
    expect(fonts[1]).toEqual({
      name: "Custom Display",
      altName: "Arial",
      family: "decorative",
    });
  });

  it("skips font entries with no name", () => {
    const fonts = parseFontTable(
      `<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:font><w:altName w:val="X"/></w:font>
        <w:font w:name="Keep"/>
      </w:fonts>`,
    );
    expect(fonts).toEqual([{ name: "Keep" }]);
  });
});

describe("DOCX font table round-trip", () => {
  it("imports word/fontTable.xml onto the document", async () => {
    const document = await importWithFontTable(FONT_TABLE_XML);
    expect(document.fontTable).toHaveLength(2);
    expect(document.fontTable![0]!.name).toBe("Calibri");
    expect(document.fontTable![0]!.altName).toBe("Carlito");
  });

  it("leaves fontTable absent when the part is missing", async () => {
    const document = await importWithFontTable(null);
    expect(document.fontTable).toBeUndefined();
  });

  it("re-emits the font table, content type, and relationship on export", async () => {
    const document = await importWithFontTable(FONT_TABLE_XML);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );

    const fontTableXml = await zip.file("word/fontTable.xml")?.async("string");
    expect(fontTableXml).toBeTruthy();
    expect(fontTableXml).toContain('<w:font w:name="Calibri">');
    expect(fontTableXml).toContain('<w:altName w:val="Carlito"/>');
    expect(fontTableXml).toContain('<w:family w:val="swiss"/>');
    expect(fontTableXml).toContain('w:usb0="E4002EFF"');
    expect(fontTableXml).toContain('<w:font w:name="Custom Display">');

    const contentTypes = await zip.file("[Content_Types].xml")?.async("string");
    expect(contentTypes).toContain("/word/fontTable.xml");
    expect(contentTypes).toContain("wordprocessingml.fontTable+xml");

    const rels = await zip
      .file("word/_rels/document.xml.rels")
      ?.async("string");
    expect(rels).toContain('Target="fontTable.xml"');
    expect(rels).toContain("/fontTable");
  });

  it("writes no font table part when the document has none", async () => {
    const document = await importWithFontTable(null);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    expect(zip.file("word/fontTable.xml")).toBeNull();
    const contentTypes = await zip.file("[Content_Types].xml")?.async("string");
    expect(contentTypes ?? "").not.toContain("fontTable");
  });
});
it("uses constant Courier New advances and matching PDF faces", async () => {
  const family = '"Courier New", monospace';
  const provider = getFontMetricsProvider();
  for (const char of ["i", "W", " "]) {
    expect(
      provider.getAdvanceWidthPx(family, false, false, char.charCodeAt(0), 20),
    ).toBe(12);
  }
  const registry = new PdfFontRegistry();
  await registry.loadBundledUnicodeFaces({ families: [family] });
  expect(
    registry.resolveFontFace({ fontFamily: family, bold: true, italic: true })
      .pdfResource,
  ).toMatchObject({ kind: "base14", baseFont: "Courier-BoldOblique" });
});
