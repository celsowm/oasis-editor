import {
  getRunImage,
  getRunTextBox,
  getRunField,
  getRunFieldChar,
  getRunFieldInstruction,
  getRunFootnoteReference,
  getRunEndnoteReference,
  getRunSym,
} from "@/core/model.js";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import {
  getPageContentWidth,
  getParagraphText,
  getParagraphById,
  resolveEffectiveParagraphStyle,
} from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import {
  getLineStartInset,
  getAvailableWidth,
  getListLabelInset,
} from "@/core/geometry/indentation.js";
import {
  projectDocumentLayout,
  projectParagraphLayout,
} from "@/layoutProjection/index.js";
import {
  decodePdf,
  getDocumentParagraphs,
  importComplexDocument,
  importLoremComplexDocument,
  pdfColorCommand,
} from "./docxTestHelpers.js";

async function buildDocxWithSingleParagraph(
  indAttributes: string,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:ind ${indAttributes}/>
      </w:pPr>
      <w:r><w:t>Indented paragraph</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  zip.file("word/document.xml", documentXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

async function buildDocxWithContextualSpacing(
  paragraphProperties: string,
  stylesXml?: string,
  settingsXml?: string,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>${paragraphProperties}</w:pPr>
      <w:r><w:t>Contextual spacing</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  zip.file("word/document.xml", documentXml);
  if (stylesXml) {
    zip.file("word/styles.xml", stylesXml);
  }
  if (settingsXml) {
    zip.file("word/settings.xml", settingsXml);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

async function buildDocxWithNormalFirstLineAndExplicitZero(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:ind w:firstLine="0"/></w:pPr>
      <w:r><w:t>14    DA CLASSIFICAÇÃO NOS TERMOS DA LEI DE ACESSO A INFORMAÇÃO</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:ind w:firstLine="720"/></w:pPr>
  </w:style>
</w:styles>`;
  zip.file("word/document.xml", documentXml);
  zip.file("word/styles.xml", stylesXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

async function buildDocxWithLastRenderedPageBreak(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Before rendered break</w:t></w:r></w:p>
    <w:p><w:r><w:lastRenderedPageBreak/><w:t>After rendered break</w:t></w:r></w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  zip.file("word/document.xml", documentXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX paragraph import", () => {
  it("preserves long lorem paragraphs and page-break-only paragraphs structurally", async () => {
    const document = await importLoremComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const firstChapter = paragraphs.find(
      (paragraph) => getParagraphText(paragraph) === "Capítulo 1",
    );
    const secondChapter = paragraphs.find(
      (paragraph) => getParagraphText(paragraph) === "Capítulo 2",
    );
    const firstLorem =
      paragraphs[
        paragraphs.findIndex((paragraph) => paragraph === firstChapter) + 1
      ]!;

    expect(firstChapter?.style?.styleId?.toLowerCase()).toBe("heading1");
    expect(secondChapter?.style?.pageBreakBefore).toBe(true);
    expect(getParagraphText(firstLorem)).toHaveLength(2015);
    expect(getParagraphText(firstLorem)).not.toContain("\n");
    expect(firstLorem.style?.align).toBe("justify");
    expect(
      paragraphs.some((paragraph) =>
        getParagraphText(paragraph).includes("\f"),
      ),
    ).toBe(false);
    expect(
      paragraphs.filter(
        (paragraph) => getParagraphText(paragraph).length === 0,
      ),
    ).toHaveLength(0);
  });

  it("creates a valid canonical selection when imported doc uses sections with empty legacy blocks", async () => {
    const document = await importLoremComplexDocument();
    expect((document.sections?.length ?? 0) > 0).toBe(true);

    const state = createEditorStateFromDocument(document);
    const focusedParagraph = getParagraphById(
      state.document,
      state.selection.focus.paragraphId,
    );

    expect(state.activeZone).toBe("main");
    expect(focusedParagraph).toBeDefined();
  });

  it("lays out imported lorem text by wrapping one real paragraph instead of forced line breaks", async () => {
    const document = await importLoremComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const firstLorem = paragraphs.find(
      (paragraph) => getParagraphText(paragraph).length === 2015,
    )!;
    const pageSettings =
      document.sections?.[0]?.pageSettings ?? document.pageSettings;
    const layout = projectParagraphLayout(
      firstLorem,
      undefined,
      undefined,
      document.styles,
      pageSettings ? getPageContentWidth(pageSettings) : undefined,
    );
    const lineTexts = layout.lines.map((line) =>
      line.fragments
        .map((fragment) => fragment.text)
        .join("")
        .trim(),
    );

    expect(getParagraphText(firstLorem)).not.toContain("\n");
    expect(layout.lines.length).toBeGreaterThan(10);
    expect(lineTexts).not.toContain("Sed");
  });

  it("keeps Heading 1 spacing before at the top of the first imported page", async () => {
    const document = await importLoremComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const firstChapter = paragraphs.find(
      (paragraph) => getParagraphText(paragraph) === "Capítulo 1",
    )!;
    const effectiveStyle = resolveEffectiveParagraphStyle(
      firstChapter.style,
      document.styles,
    );
    const layout = projectDocumentLayout(
      document,
      undefined,
      undefined,
      undefined,
    );
    const firstBlock = layout.pages[0]!.blocks[0]!;
    const lineHeights = firstBlock.layout!.lines.reduce(
      (sum, line) => sum + line.height,
      0,
    );

    expect(effectiveStyle.spacingBefore).toBe(32);
    expect(effectiveStyle.spacingAfter).toBe(0);
    expect(firstBlock.sourceBlockId).toBe(firstChapter.id);
    expect(firstBlock.layout?.startOffset).toBe(0);
    expect(firstBlock.estimatedHeight).toBeCloseTo(lineHeights + 32, 4);
  }, 20_000);

  it("imports positional tabs, alternative HTML chunks and vertical section alignment", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <w:body>
        <w:p><w:r><w:t>LEFT</w:t><w:ptab w:alignment="right" w:relativeTo="margin" w:leader="dot"/><w:t>RIGHT</w:t></w:r></w:p>
        <w:altChunk r:id="rId1"/>
        <w:p><w:r><w:t>END</w:t></w:r></w:p>
        <w:sectPr><w:vAlign w:val="center"/></w:sectPr>
      </w:body>
    </w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="fragment.html"/>
    </Relationships>`,
    );
    zip.file("word/fragment.html", "<p>HTML <b>fragment</b></p>");
    const doc = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraphs = getDocumentParagraphs(doc);
    expect(paragraphs.map(getParagraphText)).toEqual([
      "LEFT\tRIGHT",
      "HTML fragment",
      "END",
    ]);
    expect(paragraphs[1]!.runs.at(-1)?.styles?.bold).toBe(true);
    const page = projectDocumentLayout(doc).pages[0]!;
    const line = page.blocks[0]!.layout!.lines[0]!;
    expect(line.resolvedTabs?.[4]).toMatchObject({
      type: "right",
      leader: "dot",
    });
    expect(line.slots.at(-1)?.left).toBeCloseTo(
      getPageContentWidth(page.pageSettings),
    );
    expect(page.bodyTop).toBeGreaterThan(page.pageSettings.height / 3);
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(
      getDocumentParagraphs(reopened)[0]!.runs[1]?.styles?.positionalTab,
    ).toMatchObject({
      alignment: "right",
      relativeTo: "margin",
      leader: "dot",
    });
  });

  it("preserves direct spacing equal to editor defaults and inherits omitted line spacing", async () => {
    const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
        <w:pPr><w:spacing w:before="240" w:after="0" w:line="360"/></w:pPr>
      </w:style>
      <w:style w:type="paragraph" w:styleId="Body"><w:basedOn w:val="Normal"/></w:style>
    </w:styles>`;
    const spacing = async (direct: string) => {
      const document = await importDocxToEditorDocument(
        await buildDocxWithContextualSpacing(
          `<w:pStyle w:val="Body"/>${direct}`,
          styles,
        ),
      );
      return resolveEffectiveParagraphStyle(
        getDocumentParagraphs(document)[0]!.style,
        document.styles,
      );
    };
    expect(await spacing("")).toMatchObject({ lineHeight: 1.5 });
    expect(
      await spacing('<w:spacing w:before="0" w:after="120" w:line="276"/>'),
    ).toMatchObject({ spacingBefore: 0, spacingAfter: 8, lineHeight: 1.15 });
  });

  it("imports direct DOCX contextual paragraph spacing", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing("<w:contextualSpacing/>"),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const effectiveStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      document.styles,
    );

    expect(paragraph.style?.contextualSpacing).toBe(true);
    expect(effectiveStyle.contextualSpacing).toBe(true);
  });

  it("imports direct DOCX mirrored indents", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing("<w:mirrorIndents/>"),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.mirrorIndents).toBe(true);
  });

  it("imports w:lineRule=atLeast as an absolute px line height with the rule", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing(
        '<w:spacing w:line="24" w:lineRule="atLeast"/>',
      ),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.lineRule).toBe("atLeast");
    // 24 twips = 1.2pt = 1.6px (not the 0.1 multiplier the old code produced).
    expect(paragraph.style?.lineHeight).toBeCloseTo(1.6, 3);
  });

  it("imports w:spacing without lineRule as a multiplier", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing('<w:spacing w:line="360"/>'),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.lineRule).toBeUndefined();
    expect(paragraph.style?.lineHeight).toBeCloseTo(1.5, 5);
  });

  it("inherits DOCX contextual paragraph spacing from a named paragraph style", async () => {
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="SameStyle">
    <w:name w:val="Same Style"/>
    <w:pPr><w:contextualSpacing/></w:pPr>
  </w:style>
</w:styles>`;
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing(
        '<w:pStyle w:val="SameStyle"/>',
        stylesXml,
      ),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const effectiveStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      document.styles,
    );

    expect(paragraph.style?.styleId).toBe("SameStyle");
    expect(document.styles?.SameStyle?.paragraphStyle?.contextualSpacing).toBe(
      true,
    );
    expect(effectiveStyle.contextualSpacing).toBe(true);
  });

  it("does not enable DOCX contextual spacing when the value is off", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing('<w:contextualSpacing w:val="0"/>'),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const effectiveStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      document.styles,
    );

    // Explicit `w:val="0"` is retained as `false` so it can override an
    // inherited style that turns contextual spacing on.
    expect(paragraph.style?.contextualSpacing).toBe(false);
    expect(effectiveStyle.contextualSpacing).toBe(false);
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(document),
    );
    expect(getDocumentParagraphs(reopened)[0]!.style?.contextualSpacing).toBe(
      false,
    );
  });

  it("imports DOCX paragraph tab stops", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing(`
        <w:tabs>
          <w:tab w:val="left" w:pos="720"/>
          <w:tab w:val="right" w:pos="1440" w:leader="dot"/>
          <w:tab w:val="decimal" w:pos="2160" w:leader="hyphen"/>
          <w:tab w:val="bar" w:pos="2880"/>
          <w:tab w:val="clear" w:pos="3600"/>
        </w:tabs>
      `),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.tabs).toEqual([
      { position: 36, type: "left" },
      { position: 72, type: "right", leader: "dot" },
      { position: 108, type: "decimal", leader: "hyphen" },
      { position: 144, type: "bar" },
      { position: 180, type: "clear" },
    ]);
  });

  it("imports DOCX default tab stop from settings and uses it for tab layout", async () => {
    const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="480"/>
</w:settings>`;
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing("", undefined, settingsXml),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    paragraph.runs[0]!.text = "a\tb";
    const layout = projectParagraphLayout(
      paragraph,
      undefined,
      undefined,
      document.styles,
      600,
      undefined,
      document.settings?.defaultTabStop,
    );
    const afterTab = layout.lines[0]!.slots.find((slot) => slot.offset === 2);

    expect(document.settings?.defaultTabStop).toBe(24);
    expect(afterTab?.left).toBeCloseTo(32, 4);
  });

  it("imports hyphenation settings from settings.xml", async () => {
    const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:autoHyphenation/>
  <w:consecutiveHyphenLimit w:val="2"/>
  <w:hyphenationZone w:val="360"/>
  <w:doNotHyphenateCaps/>
</w:settings>`;
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing("", undefined, settingsXml),
    );

    expect(document.settings?.autoHyphenation).toBe(true);
    expect(document.settings?.consecutiveHyphenLimit).toBe(2);
    expect(document.settings?.hyphenationZone).toBe(18);
    expect(document.settings?.doNotHyphenateCaps).toBe(true);
  });

  it("imports DOCX no-break and soft hyphen run content", async () => {
    const zip = new JSZip();
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:t>non</w:t>
        <w:noBreakHyphen/>
        <w:t>breaking soft</w:t>
        <w:softHyphen/>
        <w:t>hyphen</w:t>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
    zip.file("word/document.xml", documentXml);

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(getParagraphText(paragraph)).toBe("non‑breaking soft­hyphen");
  });

  it("preserves first-line indentation from DOCX in projected layout slots", async () => {
    const document = await importLoremComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const firstIndentedParagraph = paragraphs.find(
      (paragraph) => (paragraph.style?.indentFirstLine ?? 0) > 0,
    );
    const pageSettings =
      document.sections?.[0]?.pageSettings ?? document.pageSettings;

    expect(firstIndentedParagraph).toBeDefined();
    expect(firstIndentedParagraph!.style?.indentFirstLine).toBeCloseTo(29, 0);

    const layout = projectParagraphLayout(
      firstIndentedParagraph!,
      undefined,
      undefined,
      document.styles,
      pageSettings ? getPageContentWidth(pageSettings) : undefined,
    );

    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.lines[0]!.slots[0]?.left ?? 0).toBeCloseTo(29, 0);
    expect(layout.lines[1]!.slots[0]?.left ?? 0).toBeCloseTo(0, 0);
  });

  it("imports images with correct dimensions from DOCX", async () => {
    const document = await importLoremComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const imageParagraph = paragraphs.find((p) =>
      p.runs.some((r) => getRunImage(r)),
    );

    expect(imageParagraph).toBeDefined();
    const imageRun = imageParagraph!.runs.find((r) => getRunImage(r))!;
    expect(imageRun.text).toBe("￼");
    expect(getRunImage(imageRun)?.width).toBe(557);
    expect(getRunImage(imageRun)?.height).toBe(278);
    expect(getRunImage(imageRun)?.src).toMatch(/^asset:/);

    const assetId = getRunImage(imageRun)!.src.split(":")[1]!;
    expect(document.assets?.[assetId]).toBeDefined();
    expect(document.assets?.[assetId]?.url).toMatch(/^data:image\/png;base64,/);
  });

  it("imports inline image crop (a:srcRect) and transform (a:xfrm)", async () => {
    const pngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0">
            <wp:extent cx="952500" cy="476250"/>
            <wp:docPr id="1" name="Picture" descr="alt text"/>
            <a:graphic>
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic>
                  <pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rId1"/>
                    <a:srcRect l="10000" t="5000" r="20000" b="0"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm rot="5400000" flipH="1">
                      <a:off x="0" y="0"/>
                      <a:ext cx="952500" cy="476250"/>
                    </a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`,
    );
    zip.file("word/media/image1.png", pngBase64, { base64: true });

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const imageRun = paragraph.runs.find((r) => getRunImage(r))!;

    expect(getRunImage(imageRun)?.width).toBe(100);
    expect(getRunImage(imageRun)?.height).toBe(50);
    expect(getRunImage(imageRun)?.alt).toBe("alt text");
    expect(getRunImage(imageRun)?.crop).toEqual({
      left: 0.1,
      top: 0.05,
      right: 0.2,
      bottom: undefined,
    });
    expect(getRunImage(imageRun)?.rotation).toBe(90);
    expect(getRunImage(imageRun)?.flipH).toBe(true);
    expect(getRunImage(imageRun)?.flipV).toBeUndefined();
    expect(getRunImage(imageRun)?.fillMode).toBeUndefined();
  });

  it("imports inline image tile fill mode (a:tile)", async () => {
    const pngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0">
            <wp:extent cx="952500" cy="476250"/>
            <wp:docPr id="1" name="Picture"/>
            <a:graphic>
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic>
                  <pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rId1"/>
                    <a:tile/>
                  </pic:blipFill>
                  <pic:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`,
    );
    zip.file("word/media/image1.png", pngBase64, { base64: true });

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const imageRun = paragraph.runs.find((r) => getRunImage(r))!;

    expect(getRunImage(imageRun)?.fillMode).toBe("tile");
  });

  it("imports linked inline images without fetching external targets", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0">
            <wp:extent cx="952500" cy="476250"/>
            <wp:docPr id="1" name="Picture" descr="linked alt"/>
            <a:graphic>
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic>
                  <pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:link="rId1"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/image.png" TargetMode="External"/>
</Relationships>`,
    );

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const imageRun = paragraph.runs.find((r) => getRunImage(r))!;

    expect(imageRun.text).toBe("￼");
    expect(getRunImage(imageRun)?.src).toBe("");
    expect(getRunImage(imageRun)?.linkedSrc).toBe(
      "https://example.com/image.png",
    );
    expect(getRunImage(imageRun)?.width).toBe(100);
    expect(getRunImage(imageRun)?.height).toBe(50);
    expect(getRunImage(imageRun)?.alt).toBe("linked alt");
    expect(document.assets).toBeUndefined();
  });

  it("imports VML w:pict image data as an inline image", async () => {
    const pngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body>
    <w:p>
      <w:r>
        <w:pict>
          <v:shape id="Picture 1" type="#_x0000_t75" style="width:72pt;height:36pt">
            <v:imagedata r:id="rId1" o:title="legacy alt" cropleft="6554f" croptop="3277f"/>
          </v:shape>
        </w:pict>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`,
    );
    zip.file("word/media/image1.png", pngBase64, { base64: true });

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const imageRun = paragraph.runs.find((r) => getRunImage(r))!;
    const assetId = getRunImage(imageRun)!.src.split(":")[1]!;

    expect(imageRun.text).toBe("￼");
    expect(getRunImage(imageRun)?.width).toBe(96);
    expect(getRunImage(imageRun)?.height).toBe(48);
    expect(getRunImage(imageRun)?.alt).toBe("legacy alt");
    expect(getRunImage(imageRun)?.crop?.left).toBeCloseTo(0.1, 4);
    expect(getRunImage(imageRun)?.crop?.top).toBeCloseTo(0.05, 4);
    expect(document.assets?.[assetId]?.url).toMatch(/^data:image\/png;base64,/);

    const exported = await exportEditorDocumentToDocx(document);
    const exportedZip = await JSZip.loadAsync(exported);
    const exportedXml = await exportedZip
      .file("word/document.xml")
      ?.async("string");
    expect(exportedXml).toContain("<w:drawing>");
    expect(exportedXml).not.toContain("<w:pict>");
    expect(exportedXml).toContain(
      '<a:srcRect l="10001" t="5000" r="0" b="0"/>',
    );
  });

  it("imports paragraph borders and shading, round-tripping back to DOCX", async () => {
    const zip = new JSZip();
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:pBdr>
          <w:top w:val="single" w:sz="8" w:space="0" w:color="111827"/>
          <w:left w:val="dotted" w:sz="6" w:space="0" w:color="64748B"/>
          <w:bottom w:val="dashed" w:sz="4" w:space="0" w:color="334155"/>
          <w:right w:val="nil"/>
        </w:pBdr>
        <w:shd w:val="clear" w:color="auto" w:fill="FEF3C7"/>
      </w:pPr>
      <w:r><w:t>Boxed paragraph</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
    zip.file("word/document.xml", documentXml);

    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.shading).toBe("#FEF3C7");
    expect(paragraph.style?.borderTop).toEqual({
      width: 1,
      type: "solid",
      color: "#111827",
    });
    expect(paragraph.style?.borderLeft).toEqual({
      width: 0.75,
      type: "dotted",
      color: "#64748B",
    });
    expect(paragraph.style?.borderBottom).toEqual({
      width: 0.5,
      type: "dashed",
      color: "#334155",
    });
    expect(paragraph.style?.borderRight).toEqual({
      width: 0,
      type: "none",
      color: "transparent",
    });

    const zip2 = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const reexported = await zip2.file("word/document.xml")?.async("string");
    expect(reexported).toContain("<w:pBdr>");
    expect(reexported).toContain(
      '<w:top w:val="single" w:sz="8" w:space="0" w:color="111827"/>',
    );
    expect(reexported).toContain(
      '<w:shd w:val="clear" w:color="auto" w:fill="FEF3C7"/>',
    );
  });

  it("honors explicit w:keepNext w:val='0' overriding a paragraph style", async () => {
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Sticky">
    <w:name w:val="Sticky"/>
    <w:pPr><w:keepNext/></w:pPr>
  </w:style>
</w:styles>`;
    const document = await importDocxToEditorDocument(
      await buildDocxWithContextualSpacing(
        '<w:pStyle w:val="Sticky"/><w:keepNext w:val="0"/>',
        stylesXml,
      ),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.keepWithNext).toBe(false);
    expect(
      resolveEffectiveParagraphStyle(paragraph.style, document.styles)
        .keepWithNext,
    ).toBe(false);
  });

  it.each([
    ["firstLineChars", 50, 50],
    ["hangingChars", 50, 30],
  ] as const)(
    "applies %s and character indents using the paragraph font after export",
    async (key, amount, expected) => {
      const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:jc w:val="both"/></w:pPr><w:rPr><w:sz w:val="30"/></w:rPr></w:style></w:styles>`;
      const doc = await importDocxToEditorDocument(
        await buildDocxWithContextualSpacing(
          `<w:jc w:val="left"/><w:ind w:left="800" w:leftChars="200" w:rightChars="100" w:${key}="${amount}"/>`,
          styles,
        ),
      );
      for (const current of [
        doc,
        await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
      ]) {
        const paragraph = current.sections![0]!.blocks[0]!;
        if (paragraph.type !== "paragraph")
          throw new Error("Expected paragraph");
        expect(paragraph.style?.align).toBe("left");
        expect(getLineStartInset(paragraph, current.styles, true)).toBe(
          expected,
        );
        expect(getLineStartInset(paragraph, current.styles, false)).toBe(40);
        expect(getAvailableWidth(paragraph, current.styles, 300, false)).toBe(
          240,
        );
      }
    },
  );
  it("maps OOXML start/end indents and applies hanging precedence over firstLine", async () => {
    const buffer = await buildDocxWithSingleParagraph(
      'w:start="720" w:end="360" w:firstLine="300" w:hanging="180"',
    );
    const document = await importDocxToEditorDocument(buffer);
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.indentLeft).toBe(48);
    expect(paragraph.style?.indentRight).toBe(24);
    expect(paragraph.style?.indentHanging).toBe(12);
    expect(paragraph.style?.indentFirstLine).toBeUndefined();
  });

  it("preserves explicit zero first-line indentation over imported Normal style", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithNormalFirstLineAndExplicitZero(),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const pageSettings =
      document.sections?.[0]?.pageSettings ?? document.pageSettings;

    expect(document.styles?.Normal?.paragraphStyle?.indentFirstLine).toBe(48);
    expect(paragraph.style?.indentFirstLine).toBe(0);

    const layout = projectParagraphLayout(
      paragraph,
      undefined,
      undefined,
      document.styles,
      pageSettings ? getPageContentWidth(pageSettings) : undefined,
    );

    expect(layout.lines[0]!.slots[0]?.left).toBe(0);
  });

  it("preserves manual page breaks as paragraph page breaks", async () => {
    const document = await importComplexDocument();
    const paragraphs = getDocumentParagraphs(document);
    const summary = paragraphs.find((paragraph) =>
      paragraph.runs.some((run) => run.text.includes("Sumário")),
    );
    const secondTitle = paragraphs.find(
      (paragraph, index) =>
        index > 20 &&
        paragraph.runs.some((run) => run.text.includes("TERMO DE REFERÊNCIA")),
    );
    const renderedBreakContinuation = paragraphs.find((paragraph) =>
      paragraph.runs.some((run) =>
        run.text.includes("dispositivos iOS/iPadOS e simuladores"),
      ),
    );
    const footerPageField = document.sections?.[0]?.footer
      ?.flatMap((block) => (block.type === "paragraph" ? block.runs : []))
      .find((run) => getRunField(run)?.type === "PAGE");

    expect(summary?.style?.pageBreakBefore).toBe(true);
    expect(secondTitle?.style?.pageBreakBefore).toBe(true);
    expect(renderedBreakContinuation?.style?.pageBreakBefore).toBeUndefined();
    expect(getRunField(footerPageField!)?.type).toBe("PAGE");
    expect(
      paragraphs.some((paragraph) =>
        paragraph.runs.some((run) => run.text.includes("\f")),
      ),
    ).toBe(false);
  });

  it("ignores Word lastRenderedPageBreak markers on import", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocxWithLastRenderedPageBreak(),
    );
    const paragraphs = getDocumentParagraphs(document);

    expect(paragraphs.map(getParagraphText)).toEqual([
      "Before rendered break",
      "After rendered break",
    ]);
    expect(paragraphs[1]?.style?.pageBreakBefore).toBeUndefined();
  });

  it("imports paragraph borders and carries them through PDF export", async () => {
    const zip = new JSZip();
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:pBdr>
          <w:top w:val="single" w:sz="8" w:space="0" w:color="112233"/>
          <w:left w:val="dotted" w:sz="6" w:space="0" w:color="778899"/>
        </w:pBdr>
      </w:pPr>
      <w:r><w:t>Bordered paragraph</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
    zip.file("word/document.xml", documentXml);
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );

    const pdf = decodePdf(
      await (await exportEditorDocumentToPdfBlob(document)).arrayBuffer(),
    );
    expect(pdf).toContain(pdfColorCommand("#112233", "RG"));
    expect(pdf).toContain(pdfColorCommand("#778899", "RG"));
  });
});

describe("numbering level indentation import", () => {
  async function buildDocxWithNumberedParagraph(
    ilvl: string,
    numId: string,
    abstractNumId: string,
    indLeft: string,
    indHanging: string,
    paragraphIndAttributes = "",
  ): Promise<ArrayBuffer> {
    const zip = new JSZip();
    zip.file(
      "word/numbering.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="${abstractNumId}">
    <w:lvl w:ilvl="${ilvl}">
      <w:numFmt w:val="decimal"/>
      <w:pPr><w:ind w:left="${indLeft}" w:hanging="${indHanging}"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="${numId}">
    <w:abstractNumId w:val="${abstractNumId}"/>
  </w:num>
</w:numbering>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:numPr>
          <w:ilvl w:val="${ilvl}"/>
          <w:numId w:val="${numId}"/>
        </w:numPr>
        ${paragraphIndAttributes ? `<w:ind ${paragraphIndAttributes}/>` : ""}
      </w:pPr>
      <w:r><w:t>Numbered paragraph</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    return zip.generateAsync({ type: "arraybuffer" });
  }

  it("applies numbering level w:ind to the paragraph when no explicit indent is set", async () => {
    // abstractNum level 0: left=1080 twips (72px), hanging=720 twips (48px)
    const document = await importDocxToEditorDocument(
      await buildDocxWithNumberedParagraph("0", "1", "0", "1080", "720"),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    expect(paragraph.style?.indentLeft).toBeCloseTo(72, 1);
    expect(paragraph.style?.indentHanging).toBeCloseTo(48, 1);
  });

  it("does not override an explicit paragraph-level indent with the numbering level indent", async () => {
    // Paragraph has its own explicit w:ind w:left="720" — takes priority over the level's 1080
    const document = await importDocxToEditorDocument(
      await buildDocxWithNumberedParagraph(
        "0",
        "1",
        "0",
        "1080",
        "720",
        'w:left="720" w:hanging="360"',
      ),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    // Explicit values (720 twips = 48px, 360 twips = 24px) win
    expect(paragraph.style?.indentLeft).toBeCloseTo(48, 1);
    expect(paragraph.style?.indentHanging).toBeCloseTo(24, 1);
  });
});

describe("DOCX docDefaults spacing", () => {
  it("does not leak the editor's 8px default after-spacing onto paragraphs when docDefaults omit it", async () => {
    const zip = new JSZip();
    // docDefaults set a line multiplier but NO before/after spacing; Normal is
    // empty. Word's effective after-spacing here is 0 — oasis must not fall back
    // to its blank-document default of 8px.
    zip.file(
      "word/styles.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:pPrDefault><w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="normal"/></w:style>
</w:styles>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Plain body paragraph</w:t></w:r></w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    const effective = resolveEffectiveParagraphStyle(
      paragraph.style,
      document.styles,
    );
    expect(effective.spacingAfter).toBe(0);
    expect(effective.spacingBefore).toBe(0);
  });
});

describe("DOCX numbered-paragraph suffix gap", () => {
  async function buildNumberedHeadingDocx(): Promise<ArrayBuffer> {
    const zip = new JSZip();
    // Level 0: "%1." with a hanging indent and NO w:suff (OOXML default "tab").
    zip.file(
      "word/numbering.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="2">
    <w:lvl w:ilvl="0">
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
</w:numbering>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>
        <w:tabs><w:tab w:val="left" w:pos="567"/></w:tabs>
      </w:pPr>
      <w:r><w:t>Identificação</w:t></w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`,
    );
    return zip.generateAsync({ type: "arraybuffer" });
  }

  it("advances the first-line text to the suffix tab stop and keeps the number in the hanging gutter", async () => {
    const document = await importDocxToEditorDocument(
      await buildNumberedHeadingDocx(),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;

    // Default suffix is "tab" when w:suff is absent.
    expect(paragraph.list?.suffix).toBe("tab");

    // Hanging indent left=360tw=24px, hanging=360tw=24px → number at the margin.
    const labelInset = getListLabelInset(paragraph, document.styles);
    expect(labelInset).toBeCloseTo(0, 1);

    // First-line text advances to the 567-twip (28.35pt ≈ 37.8px) tab stop,
    // leaving a visible gap; wrapped lines stay at the text indent (24px).
    const firstLineInset = getLineStartInset(paragraph, document.styles, true);
    const otherLineInset = getLineStartInset(paragraph, document.styles, false);
    expect(firstLineInset).toBeCloseTo(37.8, 0);
    expect(otherLineInset).toBeCloseTo(24, 1);
    expect(firstLineInset).toBeGreaterThan(otherLineInset);
  });
});
