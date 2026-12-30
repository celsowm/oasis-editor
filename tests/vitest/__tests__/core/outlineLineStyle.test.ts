import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  getDocumentParagraphs,
  getRunImage,
  getRunTextBox,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { PdfContentStream } from "@/export/pdf/writer/PdfContentStream.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { OasisPdfPage } from "@/export/pdf/writer/pdfTypes.js";
import type { PdfFontTable } from "@/export/pdf/writer/PdfFontTable.js";
import type { PdfImageTable } from "@/export/pdf/writer/PdfImageTable.js";
import type { PdfShadingTable } from "@/export/pdf/writer/PdfShadingTable.js";

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function buildOutlineDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`,
  );
  zip.file("word/media/image1.png", TINY_PNG_BASE64, { base64: true });
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="${WORD}"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
  <w:body>
    <w:p><w:r><w:drawing>
      <wp:inline>
        <wp:extent cx="1905000" cy="952500"/>
        <wp:docPr id="1" name="Picture 1"/>
        <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic>
            <pic:nvPicPr><pic:cNvPr id="0" name="Picture 1"/><pic:cNvPicPr/></pic:nvPicPr>
            <pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
            <pic:spPr>
              <a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              <a:ln w="28575" cap="sq"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill><a:prstDash val="dash"/><a:miter lim="400000"/></a:ln>
            </pic:spPr>
          </pic:pic>
        </a:graphicData></a:graphic>
      </wp:inline>
    </w:drawing></w:r></w:p>
    <w:p><w:r><w:drawing>
      <wp:inline>
        <wp:extent cx="1905000" cy="952500"/>
        <wp:docPr id="2" name="Box 1"/>
        <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
          <wps:wsp>
            <wps:cNvSpPr txBox="1"/>
            <wps:spPr>
              <a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
              <a:ln w="19050" cap="rnd"><a:solidFill><a:srgbClr val="112233"/></a:solidFill><a:custDash><a:ds d="400%" sp="300%"/><a:ds d="100000" sp="300000"/></a:custDash><a:bevel/></a:ln>
            </wps:spPr>
            <wps:txbx><w:txbxContent><w:p><w:r><w:t>Box text</w:t></w:r></w:p></w:txbxContent></wps:txbx>
            <wps:bodyPr/>
          </wps:wsp>
        </a:graphicData></a:graphic>
      </wp:inline>
    </w:drawing></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function outlineElements(document: Awaited<ReturnType<typeof importDocxToEditorDocument>>) {
  const paragraphs = getDocumentParagraphs(document);
  const image = paragraphs
    .flatMap((paragraph) => paragraph.runs)
    .map((run) => getRunImage(run))
    .find((candidate) => candidate);
  const textBox = paragraphs
    .flatMap((paragraph) => paragraph.runs)
    .map((run) => getRunTextBox(run))
    .find((candidate) => candidate);
  if (!image || !textBox) throw new Error("missing outline fixture");
  return { image, textBox };
}

describe("DrawingML outline caps, joins and custom dashes", () => {
  it("imports, exports and round-trips picture and shape outline styling", async () => {
    const document = await importDocxToEditorDocument(await buildOutlineDocx());
    const { image, textBox } = outlineElements(document);

    expect(image.border).toEqual({
      color: "#C00000",
      widthPt: 2.25,
      cap: "square",
      join: "miter",
      miterLimit: 4,
      dash: "dash",
    });
    expect(textBox.shape).toMatchObject({
      borderColor: "#112233",
      borderWidthPt: 1.5,
      borderCap: "round",
      borderJoin: "bevel",
      borderCustomDash: [
        { dash: 4, space: 3 },
        { dash: 1, space: 3 },
      ],
    });

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain(
      '<a:ln w="28575" cap="sq"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill><a:prstDash val="dash"/><a:miter lim="400000"/></a:ln>',
    );
    // Unchanged source markup can be preserved verbatim (including percent
    // spellings); reimport normalizes both forms to the same model values.
    expect(xml).toContain('w="19050" cap="rnd"');
    expect(xml).toContain('<a:srgbClr val="112233"/>');
    expect(xml).toContain("<a:custDash>");
    expect(xml).toContain("<a:bevel/>");

    const reimported = await importDocxToEditorDocument(exported);
    const roundTrip = outlineElements(reimported);
    expect(roundTrip.image.border).toEqual(image.border);
    expect(roundTrip.textBox.shape).toMatchObject({
      borderColor: "#112233",
      borderWidthPt: 1.5,
      borderCap: "round",
      borderJoin: "bevel",
      borderCustomDash: [
        { dash: 4, space: 3 },
        { dash: 1, space: 3 },
      ],
    });
  });

  it("serializes cap, join, miter limit and custom dash from a fresh document", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: "data:image/png;base64,AAAA",
          width: 120,
          height: 80,
          border: {
            color: "#445566",
            widthPt: 2,
            cap: "round",
            join: "bevel",
            customDash: [{ dash: 2, space: 1 }],
          },
        },
      },
      {
        text: "\uFFFC",
        textBox: {
          width: 120,
          height: 80,
          blocks: [createEditorParagraphFromRuns([{ text: "Box" }])],
          shape: {
            borderColor: "#778899",
            borderWidthPt: 1,
            borderCap: "square",
            borderJoin: "miter",
            borderMiterLimit: 3,
            borderDash: "lgDash",
          },
        },
      },
    ]);
    const exported = await exportEditorDocumentToDocx(
      createEditorDocument([paragraph]),
    );
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain(
      '<a:ln w="25400" cap="rnd"><a:solidFill><a:srgbClr val="445566"/></a:solidFill><a:custDash><a:ds d="200000" sp="100000"/></a:custDash><a:bevel/></a:ln>',
    );
    expect(xml).toContain(
      '<a:ln w="12700" cap="sq"><a:solidFill><a:srgbClr val="778899"/></a:solidFill><a:prstDash val="lgDash"/><a:miter lim="300000"/></a:ln>',
    );
  });

  it("passes text box shape outline styling to PDF path drawing", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        textBox: {
          width: 120,
          height: 80,
          blocks: [createEditorParagraphFromRuns([{ text: "Box" }])],
          shape: {
            borderColor: "#778899",
            borderWidthPt: 2,
            borderCap: "round",
            borderJoin: "bevel",
            borderCustomDash: [{ dash: 2, space: 1 }],
          },
        },
      },
    ]);
    const drawPath = vi.spyOn(OasisPdfWriter.prototype, "drawPath");
    try {
      await exportEditorDocumentToPdf(createEditorDocument([paragraph]));
      const call = drawPath.mock.calls.find(
        ([, options]) => options.stroke === "#778899",
      );
      if (!call) throw new Error("missing shape stroke");
      expect(call[1]).toMatchObject({
        lineCap: "round",
        lineJoin: "bevel",
        dashArray: [4, 2],
      });
    } finally {
      drawPath.mockRestore();
    }
  });

  it("emits PDF stroke cap, join, miter limit and custom dash operators", () => {
    const page: OasisPdfPage = {
      width: 600,
      height: 800,
      commands: [],
      imageResourceNames: new Set(),
      shadingResourceNames: new Set(),
      annotations: [],
    };
    const stream = new PdfContentStream(
      page,
      {} as PdfFontTable,
      { has: (): boolean => true } as unknown as PdfImageTable,
      {} as PdfShadingTable,
    );
    stream.drawPath({
      segments: [
        { type: "move", x: 10, y: 10 },
        { type: "line", x: 50, y: 10 },
      ],
      stroke: "#000000",
      lineWidth: 2,
      lineCap: "round",
      lineJoin: "bevel",
      miterLimit: 4,
      dashArray: [4, 2],
    });
    const content = page.commands.join("\n");
    expect(content).toContain("1 J");
    expect(content).toContain("2 j");
    expect(content).toContain("4 M");
    expect(content).toContain("[4 2] 0 d");
  });
});
