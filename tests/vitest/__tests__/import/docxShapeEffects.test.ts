import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { getRunTextBox, getDocumentParagraphs } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

async function buildShapeEffectsDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
  <w:body><w:p><w:r><w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0">
      <wp:extent cx="952500" cy="476250"/>
      <wp:docPr id="1" name="Effect Shape"/>
      <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
        <wps:wsp>
          <wps:cNvSpPr/>
          <wps:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="476250"/></a:xfrm>
            <a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>
            <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
            <a:ln w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>
            <a:effectLst>
              <a:outerShdw blurRad="25400" dist="38100" dir="5400000" sx="100000" sy="100000" kx="0" ky="0" algn="tl">
                <a:srgbClr val="000000"><a:alpha val="50000"/></a:srgbClr>
              </a:outerShdw>
              <a:glow rad="101600">
                <a:srgbClr val="FF0000"><a:alpha val="40000"/></a:srgbClr>
              </a:glow>
              <a:softEdge rad="63500"/>
            </a:effectLst>
          </wps:spPr>
        </wps:wsp>
      </a:graphicData></a:graphic>
    </wp:inline>
  </w:drawing></w:r></w:p><w:sectPr/></w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX shape effects", () => {
  it("imports and round-trips outer shadow, glow and soft edge", async () => {
    const document = await importDocxToEditorDocument(
      await buildShapeEffectsDocx(),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs.find((run) => getRunTextBox(run))!,
    )!;
    expect(textBox.shape?.effects).toEqual({
      outerShadow: {
        color: "#000000",
        alpha: 0.5,
        blurPt: 2,
        distPt: 3,
        dirDeg: 90,
      },
      glow: { color: "#FF0000", alpha: 0.4, radiusPt: 8 },
      softEdge: { radiusPt: 5 },
    });

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("<a:effectLst>");
    expect(xml).toContain(
      '<a:outerShdw blurRad="25400" dist="38100" dir="5400000" sx="100000" sy="100000" kx="0" ky="0" algn="tl">',
    );
    expect(xml).toContain('<a:alpha val="50000"/>');
    expect(xml).toContain('<a:glow rad="101600">');
    expect(xml).toContain('<a:softEdge rad="63500"/>');

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs.find((run) => getRunTextBox(run))!,
    )!;
    expect(reopenedBox.shape?.effects).toEqual(textBox.shape?.effects);
  });
});
