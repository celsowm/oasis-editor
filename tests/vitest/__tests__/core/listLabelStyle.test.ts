import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function buildLabelStyleDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/numbering.xml",
    `<w:numbering xmlns:w="${WORD}">
      <w:abstractNum w:abstractNumId="2">
        <w:lvl w:ilvl="0">
          <w:start w:val="1"/>
          <w:numFmt w:val="decimal"/>
          <w:lvlText w:val="%1."/>
          <w:rPr>
            <w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>
            <w:b/>
            <w:i/>
            <w:u w:val="single"/>
            <w:color w:val="FF0000"/>
            <w:sz w:val="32"/>
          </w:rPr>
        </w:lvl>
      </w:abstractNum>
      <w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>
    </w:numbering>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${WORD}"><w:body>
      <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>Item</w:t></w:r></w:p>
    </w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("numbering-level label run properties", () => {
  it("imports, exports and renders w:lvl/w:rPr label formatting", async () => {
    const doc = await importDocxToEditorDocument(await buildLabelStyleDocx());
    const [paragraph] = getDocumentParagraphs(doc);
    expect(paragraph!.list?.labelStyle).toMatchObject({
      fontFamily: "Arial",
      bold: true,
      italic: true,
      underline: true,
      color: "#FF0000",
    });
    expect(paragraph!.list?.labelStyle?.fontSize).toBeCloseTo((16 / 72) * 96, 4);

    const exported = await exportEditorDocumentToDocx(doc);
    const zip = await JSZip.loadAsync(exported);
    const numbering = (await zip.file("word/numbering.xml")?.async("string")) ?? "";
    expect(numbering).toContain('<w:rFonts w:ascii="Arial" w:hAnsi="Arial"');
    expect(numbering).toContain("<w:b/>");
    expect(numbering).toContain("<w:i/>");
    expect(numbering).toContain('<w:u w:val="single"/>');
    expect(numbering).toContain('<w:color w:val="FF0000"/>');
    expect(numbering).toContain('<w:sz w:val="32"/>');

    const reimported = await importDocxToEditorDocument(exported);
    expect(
      getDocumentParagraphs(reimported)[0]!.list?.labelStyle,
    ).toMatchObject({
      fontFamily: "Arial",
      bold: true,
      italic: true,
      underline: true,
      color: "#FF0000",
    });

    const pdfDoc = createEditorDocument([createEditorParagraph("Item")]);
    getDocumentParagraphs(pdfDoc)[0]!.list = {
      kind: "ordered",
      level: 0,
      instanceId: "label-style",
      format: "decimal",
      levelText: "%1.",
      labelStyle: paragraph!.list!.labelStyle,
    };
    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      await exportEditorDocumentToPdf(pdfDoc);
      const label = drawText.mock.calls.find(([, options]) => options.text === "1.");
      expect(label?.[1]).toMatchObject({
        bold: true,
        italic: true,
        color: "#FF0000",
      });
      expect(label?.[1].fontSize).toBeCloseTo(16, 3);
    } finally {
      drawText.mockRestore();
    }
  });
});
