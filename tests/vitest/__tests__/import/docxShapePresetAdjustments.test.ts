import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getDocumentParagraphs, getRunTextBox } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";

async function packageWithShape(preset: string, avLst: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:wps="${WPS}"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="1905000" cy="952500"/><wp:docPr id="1" name="Shape"/><a:graphic><a:graphicData uri="${WPS}"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="${preset}">${avLst}</a:prstGeom><a:solidFill><a:srgbClr val="4472C4"/></a:solidFill></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("shape preset geometry adjustments", () => {
  it("imports and exports a:prstGeom adjustment values", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithShape(
        "roundRect",
        '<a:avLst><a:gd name="adj" fmla="val 30000"/><a:gd name="adj2" fmla="val 12500"/></a:avLst>',
      ),
    );
    const textBox = getRunTextBox(getDocumentParagraphs(document)[0]!.runs[0]!)!;
    expect(textBox.shape?.preset).toBe("roundRect");
    expect(textBox.shape?.adjustments).toEqual({ adj: 30000, adj2: 12500 });

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('<a:prstGeom prst="roundRect">');
    expect(xml).toContain('<a:gd name="adj" fmla="val 30000"/>');
    expect(xml).toContain('<a:gd name="adj2" fmla="val 12500"/>');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.shape?.adjustments).toEqual({ adj: 30000, adj2: 12500 });
  });

  it("keeps unsupported preset names editable as preset geometry instead of opaque", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithShape("futureShape", "<a:avLst/>"),
    );
    const textBox = getRunTextBox(getDocumentParagraphs(document)[0]!.runs[0]!)!;
    expect(textBox.shape?.preset).toBe("futureShape");
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('<a:prstGeom prst="futureShape">');
  });
});
