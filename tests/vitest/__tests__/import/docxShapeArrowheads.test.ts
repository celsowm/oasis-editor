import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getDocumentParagraphs, getRunTextBox } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";

async function packageWithConnector(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:wps="${WPS}"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="1905000" cy="952500"/><wp:docPr id="1" name="Connector"/><a:graphic><a:graphicData uri="${WPS}"><wps:wsp>` +
      '<wps:cNvCnPr><a:stCxn id="5" idx="2"/><a:endCxn id="7" idx="4"/></wps:cNvCnPr>' +
      '<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm>' +
      '<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom>' +
      '<a:ln w="19050"><a:solidFill><a:srgbClr val="112233"/></a:solidFill><a:headEnd type="triangle" w="lg" len="sm"/><a:tailEnd type="stealth" w="med" len="lg"/></a:ln>' +
      '</wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>',
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("shape arrowheads and connectors", () => {
  it("imports, exports and reimports arrowheads and connection references", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithConnector(),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.shape).toMatchObject({
      preset: "straightConnector1",
      borderColor: "#112233",
      borderWidthPt: 1.5,
      headEnd: { type: "triangle", width: "lg", length: "sm" },
      tailEnd: { type: "stealth", width: "med", length: "lg" },
      connector: {
        start: { shapeId: "5", siteIndex: 2 },
        end: { shapeId: "7", siteIndex: 4 },
      },
    });
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wps:cNvCnPr>");
    expect(xml).toContain('<a:stCxn id="5" idx="2"/>');
    expect(xml).toContain('<a:endCxn id="7" idx="4"/>');
    expect(xml).toContain('<a:headEnd type="triangle" w="lg" len="sm"/>');
    expect(xml).toContain('<a:tailEnd type="stealth" w="med" len="lg"/>');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.shape?.headEnd).toEqual(textBox.shape?.headEnd);
    expect(reopenedBox.shape?.tailEnd).toEqual(textBox.shape?.tailEnd);
    expect(reopenedBox.shape?.connector).toEqual(textBox.shape?.connector);
    const pdf = await exportEditorDocumentToPdfBlob(document);
    expect(pdf.size).toBeGreaterThan(100);
  });
});
