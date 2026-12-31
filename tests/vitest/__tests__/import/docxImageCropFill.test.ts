import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { getRunImage, getDocumentParagraphs } from "@/core/model.js";
import type { EditorDocument, EditorImageRunData } from "@/core/model.js";
import { createEditorDocument, createEditorParagraphFromRuns } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { drawImageFragment } from "@/ui/canvas/paragraph/canvasInlineImage.js";
import { PdfContentStream } from "@/export/pdf/writer/PdfContentStream.js";
import type { OasisPdfPage } from "@/export/pdf/writer/pdfTypes.js";
import type { PdfFontTable } from "@/export/pdf/writer/PdfFontTable.js";
import type { PdfImageTable } from "@/export/pdf/writer/PdfImageTable.js";
import type { PdfShadingTable } from "@/export/pdf/writer/PdfShadingTable.js";
import { decodePdf } from "./docxTestHelpers.js";

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;

async function buildImageDocx(blipFillInner: string): Promise<ArrayBuffer> {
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
                    ${blipFillInner}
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
  zip.file("word/media/image1.png", PNG_BASE64, { base64: true });
  return zip.generateAsync({ type: "arraybuffer" });
}

function importedImage(document: EditorDocument): EditorImageRunData {
  const paragraph = getDocumentParagraphs(document)[0]!;
  return getRunImage(paragraph.runs.find((r) => getRunImage(r))!)!;
}

async function readDocumentXml(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  return (await zip.file("word/document.xml")?.async("string")) ?? "";
}

describe("DOCX image fillRect and tile options", () => {
  it("imports a:fillRect insets", async () => {
    const document = await importDocxToEditorDocument(
      await buildImageDocx(
        '<a:stretch><a:fillRect l="10000" t="5000" r="20000" b="15000"/></a:stretch>',
      ),
    );
    expect(importedImage(document).fillRect).toEqual({
      left: 0.1,
      top: 0.05,
      right: 0.2,
      bottom: 0.15,
    });
  });

  it("imports a:tile offset, scale, flip and alignment", async () => {
    const document = await importDocxToEditorDocument(
      await buildImageDocx(
        '<a:tile tx="9525" ty="19050" sx="50000" sy="25000" flip="xy" algn="ctr"/>',
      ),
    );
    expect(importedImage(document).fillMode).toBe("tile");
    expect(importedImage(document).tile).toEqual({
      offsetX: 1,
      offsetY: 2,
      scaleX: 0.5,
      scaleY: 0.25,
      flip: "xy",
      alignment: "ctr",
    });
  });

  it("round-trips fillRect and tile options through DOCX", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: PNG_DATA_URL,
          width: 100,
          height: 50,
          fillRect: { left: 0.1, top: 0.05, right: 0.2, bottom: 0.15 },
        },
      },
      {
        text: "\uFFFC",
        image: {
          src: PNG_DATA_URL,
          width: 100,
          height: 50,
          fillMode: "tile",
          tile: {
            offsetX: 1,
            offsetY: 2,
            scaleX: 0.5,
            scaleY: 0.25,
            flip: "xy",
            alignment: "ctr",
          },
        },
      },
    ]);
    const buffer = await exportEditorDocumentToDocx(
      createEditorDocument([paragraph]),
    );
    const xml = await readDocumentXml(buffer);
    expect(xml).toContain(
      '<a:fillRect l="10000" t="5000" r="20000" b="15000"/>',
    );
    expect(xml).toContain(
      '<a:tile tx="9525" ty="19050" sx="50000" sy="25000" flip="xy" algn="ctr"/>',
    );

    const reimported = await importDocxToEditorDocument(buffer);
    const runs = getDocumentParagraphs(reimported)[0]!.runs;
    const images = runs
      .map((run) => getRunImage(run))
      .filter((image): image is EditorImageRunData => Boolean(image));
    expect(images[0]?.fillRect).toEqual({
      left: 0.1,
      top: 0.05,
      right: 0.2,
      bottom: 0.15,
    });
    expect(images[1]?.fillMode).toBe("tile");
    expect(images[1]?.tile).toEqual({
      offsetX: 1,
      offsetY: 2,
      scaleX: 0.5,
      scaleY: 0.25,
      flip: "xy",
      alignment: "ctr",
    });
  });
});

type Call = [string, ...unknown[]];

function createRecordingContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Call[];
} {
  const calls: Call[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args]);
    };
  const ctx = {
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    drawImage: record("drawImage"),
    beginPath: record("beginPath"),
    rect: record("rect"),
    clip: record("clip"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    setLineDash: record("setLineDash"),
    createPattern: (): CanvasPattern => ({}) as CanvasPattern,
    set strokeStyle(value: string) {
      calls.push(["strokeStyle", value]);
    },
    set lineWidth(value: number) {
      calls.push(["lineWidth", value]);
    },
    set lineCap(value: string) {
      calls.push(["lineCap", value]);
    },
    set lineJoin(value: string) {
      calls.push(["lineJoin", value]);
    },
    set miterLimit(value: number) {
      calls.push(["miterLimit", value]);
    },
    set fillStyle(_value: unknown) {},
    set globalAlpha(_value: unknown) {},
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

const img = {
  naturalWidth: 400,
  naturalHeight: 200,
} as CanvasImageSource & { naturalWidth: number; naturalHeight: number };

function paint(image: EditorImageRunData): Call[] {
  const { ctx, calls } = createRecordingContext();
  drawImageFragment(ctx, img, image, 10, 20);
  return calls;
}

describe("canvas image fillRect and tile rendering", () => {
  it("clips to the fillRect frame and draws the inset image", () => {
    const calls = paint({
      src: "asset:1",
      width: 200,
      height: 100,
      fillRect: { left: 0.1, top: 0.2, right: 0.2, bottom: 0.1 },
    });
    expect(calls).toContainEqual(["rect", 30, 40, 140, 70]);
    expect(calls).toContainEqual(["clip"]);
    expect(calls).toContainEqual([
      "drawImage",
      img,
      0,
      0,
      400,
      200,
      30,
      40,
      140,
      70,
    ]);
  });

  it("tiles using scale, alignment, offset and per-tile flip", () => {
    const calls = paint({
      src: "asset:1",
      width: 100,
      height: 50,
      fillMode: "tile",
      tile: {
        scaleX: 0.125,
        scaleY: 0.125,
        alignment: "ctr",
        offsetX: 10,
        offsetY: 5,
        flip: "xy",
      },
    });
    // 400*0.125 = 50, 200*0.125 = 25; frame is 100x50.
    expect(calls).toContainEqual(["rect", 10, 20, 100, 50]);
    const draws = calls.filter((call) => call[0] === "drawImage");
    expect(draws).toHaveLength(9);
    expect(draws[0]).toEqual([
      "drawImage",
      img,
      0,
      0,
      400,
      200,
      -25,
      -12.5,
      50,
      25,
    ]);
    const flips = calls.filter(
      (call) => call[0] === "scale" && call[1] === -1 && call[2] === -1,
    );
    expect(flips).toHaveLength(9);
  });
});

function createPdfImageDocument(image: EditorImageRunData): EditorDocument {
  return {
    id: "pdf-image-fill-document",
    assets: { tiny: { id: "tiny", url: "data:image/jpeg;base64,/9j/2Q==" } },
    sections: [
      {
        id: "section-1",
        pageSettings: {
          width: 240,
          height: 240,
          orientation: "portrait",
          margins: {
            top: 48,
            right: 48,
            bottom: 48,
            left: 48,
            header: 24,
            footer: 24,
            gutter: 0,
          },
        },
        blocks: [
          {
            id: "image-paragraph",
            type: "paragraph",
            style: { spacingAfter: 0 },
            runs: [
              {
                id: "image-run",
                text: "\uFFFC",
                kind: "image" as const,
                image,
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("PDF image fillRect and tile rendering", () => {
  it("clips a fillRect image to the inset frame", async () => {
    const blob = await exportEditorDocumentToPdfBlob(
      createPdfImageDocument({
        src: "asset:tiny",
        width: 32,
        height: 24,
        fillRect: { left: 0.25, top: 0.25, right: 0.25, bottom: 0.25 },
      }),
    );
    const content = decodePdf(await blob.arrayBuffer());
    expect(content).toContain("re\nW\nn");
    expect(content).toContain(" Do\n");
  });

  it("draws repeated tiles clipped to the frame", async () => {
    const blob = await exportEditorDocumentToPdfBlob(
      createPdfImageDocument({
        src: "asset:tiny",
        width: 32,
        height: 24,
        fillMode: "tile",
        tile: { scaleX: 0.5, scaleY: 0.5, alignment: "tl", flip: "x" },
      }),
    );
    const content = decodePdf(await blob.arrayBuffer());
    expect(content).toContain("re\nW\nn");
    const imageDraws = content.match(/\/Im\d+ Do/g) ?? [];
    expect(imageDraws.length).toBe(9);
  });

  it("supports image flips in the PDF image matrix", () => {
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
    stream.drawImage({
      resourceName: "Im1",
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      flipX: true,
      flipY: true,
    });
    const content = page.commands.join("\n");
    expect(content).toContain("-200 0 0 -100 300 700 cm");
  });
});
