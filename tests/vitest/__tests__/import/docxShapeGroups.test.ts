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
const WPG = "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";

function shape(
  id: number,
  x: number,
  y: number,
  cx: number,
  cy: number,
  fill: string,
  text: string,
): string {
  return (
    `<wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></wps:spPr>` +
    `<wps:txbx><w:txbxContent><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:txbxContent></wps:txbx>` +
    `<wps:bodyPr/></wps:wsp>`
  );
}

function nestedGroup(id: number, x: number, y: number): string {
  return (
    `<wpg:grpSp><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="${x}" y="${y}"/>` +
    `<a:ext cx="952500" cy="476250"/><a:chOff x="0" y="0"/><a:chExt cx="952500" cy="476250"/></a:xfrm></wpg:grpSpPr>` +
    shape(id, 0, 0, 952500, 476250, "00AA00", "Nested") +
    `</wpg:grpSp>`
  );
}

async function packageWithGroup(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:wps="${WPS}" xmlns:wpg="${WPG}">` +
      `<w:body><w:p><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
      `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>` +
      `<wp:extent cx="1905000" cy="952500"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="1" name="Group 1"/>` +
      `<a:graphic><a:graphicData uri="${WPG}"><wpg:wgp><wpg:cNvGrpSpPr/>` +
      `<wpg:grpSpPr><a:xfrm rot="5400000" flipH="1"><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/><a:chOff x="0" y="0"/><a:chExt cx="1905000" cy="952500"/></a:xfrm></wpg:grpSpPr>` +
      shape(2, 0, 0, 952500, 476250, "FF0000", "Red") +
      nestedGroup(3, 952500, 476250) +
      `</wpg:wgp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("WordprocessingGroup import, export and render", () => {
  it("imports nested group hierarchies, exports wpg XML and renders PDF", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithGroup(),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.name).toBe("Group 1");
    expect(textBox.rotation).toBe(90);
    expect(textBox.floating?.relativeHeight).toBe(2);
    const group = textBox.group!;
    expect(group.flipH).toBe(true);
    expect(group.childExtentX).toBeCloseTo(200, 5);
    expect(group.children).toHaveLength(2);
    expect(group.children[0]!.data.shape?.fill).toBe("#FF0000");
    expect(group.children[0]!.data.blocks[0]).toMatchObject({
      type: "paragraph",
    });
    const nested = group.children[1]!.data.group!;
    expect(nested.children[0]!.data.shape?.fill).toBe("#00AA00");

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toMatch(/<wpg:wgp[\s>]/);
    expect(xml).toMatch(/<wpg:grpSpPr[\s>]/);
    expect(xml).toMatch(/<wpg:grpSp[\s>]/);
    expect(xml).toContain('<a:chExt cx="1905000" cy="952500"/>');
    expect(xml).toContain('rot="5400000"');
    expect(xml).toContain('flipH="1"');
    expect(xml).toContain('val="FF0000"');
    expect(xml).toContain('val="00AA00"');

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.group?.children).toHaveLength(2);
    expect(reopenedBox.group?.children[1]!.data.group?.children).toHaveLength(1);
    expect(reopenedBox.rotation).toBe(90);
    expect(reopenedBox.group?.flipH).toBe(true);

    const pdf = await exportEditorDocumentToPdfBlob(document);
    expect(pdf.size).toBeGreaterThan(100);
  });
});
