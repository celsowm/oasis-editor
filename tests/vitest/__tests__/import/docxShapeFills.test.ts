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
const R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const RELS =
  "http://schemas.openxmlformats.org/package/2006/relationships";

function shapeParagraph(fillXml: string): string {
  return (
    `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1905000" cy="952500"/>` +
    '<wp:docPr id="1" name="Shape"/><a:graphic><a:graphicData uri="' +
    WPS +
    '"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/>' +
    '<a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
    fillXml +
    '</wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  );
}

async function packageWithFills(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const body =
    shapeParagraph(
      '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="1"/></a:gradFill>',
    ) +
    shapeParagraph(
      '<a:pattFill prst="pct20"><a:fgClr><a:srgbClr val="00FF00"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill>',
    ) +
    shapeParagraph(
      '<a:blipFill><a:blip r:embed="rIdImg1"/><a:tile tx="0" ty="0" sx="50000" sy="50000" flip="none" algn="tl"/></a:blipFill>',
    );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:r="${R}" xmlns:wps="${WPS}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${RELS}"><Relationship Id="rIdImg1" Type="${R}/image" Target="media/fill.png"/></Relationships>`,
  );
  zip.file("word/media/fill.png", "aW1hZ2U=", { base64: true });
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("shape gradient, pattern and picture fills", () => {
  it("imports, exports and reimports all fill kinds", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithFills(),
    );
    const paragraphs = getDocumentParagraphs(document);
    const shapes = paragraphs.slice(0, 3).map((paragraph) => {
      const run = paragraph.runs.find((candidate) => candidate.kind === "textBox");
      if (!run || run.kind !== "textBox") throw Error("missing shape");
      return run.textBox;
    });
    expect(shapes[0]!.shape?.fillStyle).toMatchObject({
      type: "gradient",
      angle: 90,
      scaled: true,
      stops: [
        { position: 0, color: "#FF0000" },
        { position: 1, color: "#0000FF" },
      ],
    });
    expect(shapes[1]!.shape?.fillStyle).toEqual({
      type: "pattern",
      preset: "pct20",
      fgColor: "#00FF00",
      bgColor: "#FFFFFF",
    });
    expect(shapes[2]!.shape?.fillStyle).toMatchObject({
      type: "picture",
      fillMode: "tile",
      tile: { scaleX: 0.5, scaleY: 0.5, alignment: "tl" },
    });
    expect(shapes[2]!.shape?.fillStyle?.type === "picture" &&
      shapes[2]!.shape!.fillStyle.src.startsWith("asset:")).toBe(true);

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<a:gradFill>");
    expect(xml).toContain("<a:pattFill");
    expect(xml).toContain("<a:blipFill>");
    expect(xml).toContain("<a:tile");
    expect(
      Object.keys(zip.files).some(
        (path) => path.startsWith("word/media/") && path.endsWith(".png"),
      ),
    ).toBe(true);

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedShapes = getDocumentParagraphs(reopened)
      .slice(0, 3)
      .map((paragraph) => {
        const run = paragraph.runs.find(
          (candidate) => candidate.kind === "textBox",
        );
        if (!run || run.kind !== "textBox") throw Error("missing shape");
        return run.textBox;
      });
    expect(reopenedShapes[0]!.shape?.fillStyle?.type).toBe("gradient");
    expect(reopenedShapes[1]!.shape?.fillStyle).toEqual({
      type: "pattern",
      preset: "pct20",
      fgColor: "#00FF00",
      bgColor: "#FFFFFF",
    });
    expect(reopenedShapes[2]!.shape?.fillStyle).toMatchObject({
      type: "picture",
      fillMode: "tile",
    });

    const pdf = await exportEditorDocumentToPdfBlob(document);
    expect(pdf.size).toBeGreaterThan(100);
  });
});
