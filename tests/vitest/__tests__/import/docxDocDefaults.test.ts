import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  getDocumentParagraphs,
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function buildDocx(stylesXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file("word/styles.xml", stylesXml);
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>
  <w:p><w:pPr><w:pStyle w:val="Custom"/></w:pPr><w:r><w:t>Custom paragraph</w:t></w:r></w:p>
  <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>
</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX document defaults", () => {
  it("applies docDefaults paragraph and run properties to non-Normal styles", async () => {
    const docx = await buildDocx(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
  <w:docDefaults>
    <w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="24"/><w:color w:val="112233"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Custom"><w:name w:val="Custom"/></w:style>
</w:styles>`);
    const document = await importDocxToEditorDocument(docx);
    const paragraph = getDocumentParagraphs(document)[0]!;
    const paragraphStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      document.styles,
    );
    expect(paragraphStyle.spacingAfter).toBeCloseTo(11, 3);
    expect(paragraphStyle.lineHeight).toBeCloseTo(1.25, 3);
    const textStyle = resolveEffectiveTextStyleForParagraph(
      paragraph.runs[0]!.styles,
      paragraph.style?.styleId,
      document.styles,
    );
    expect(textStyle.fontFamily).toContain("Georgia");
    expect(textStyle.fontSize).toBeCloseTo(16, 3);
    expect(textStyle.color).toBe("#112233");

    const exported = await exportEditorDocumentToDocx(document);
    const stylesXml = await (await JSZip.loadAsync(exported))
      .file("word/styles.xml")!
      .async("string");
    expect(stylesXml).toContain("<w:docDefaults>");
    expect(stylesXml).toContain("<w:pPrDefault>");
    expect(stylesXml).toContain("<w:rPrDefault>");
    expect(stylesXml).toContain('w:ascii="Georgia"');
    expect(stylesXml).toContain('<w:sz w:val="24"/>');
    expect(stylesXml).toContain('<w:color w:val="112233"/>');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedText = resolveEffectiveTextStyleForParagraph(
      getDocumentParagraphs(reopened)[0]!.runs[0]!.styles,
      getDocumentParagraphs(reopened)[0]!.style?.styleId,
      reopened.styles,
    );
    expect(reopenedText.fontFamily).toContain("Georgia");
    expect(reopenedText.color).toBe("#112233");
  });

  it("normalizes omitted and explicitly empty docDefaults containers alike", async () => {
    const withoutDefaults = await buildDocx(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style></w:styles>`);
    const withEmptyDefaults = await buildDocx(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}"><w:docDefaults><w:pPrDefault><w:pPr/></w:pPrDefault><w:rPrDefault><w:rPr/></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style></w:styles>`);
    const a = await importDocxToEditorDocument(withoutDefaults);
    const b = await importDocxToEditorDocument(withEmptyDefaults);
    const effective = (document: typeof a) => {
      const p = getDocumentParagraphs(document)[0]!;
      return {
        paragraph: resolveEffectiveParagraphStyle(p.style, document.styles),
        text: resolveEffectiveTextStyleForParagraph(
          p.runs[0]!.styles,
          p.style?.styleId,
          document.styles,
        ),
      };
    };
    expect(effective(b).paragraph).toEqual(effective(a).paragraph);
    expect(effective(b).text).toEqual(effective(a).text);
  });
});
