import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { getDocumentParagraphs, getRunImage } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";

async function buildMissingImageDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><w:body><w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="952500" cy="476250"/><wp:docPr id="1" name="Missing picture" descr="missing alt"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdMissing"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdMissing" Type="${R}/image" Target="media/missing.png"/></Relationships>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX picture relationships", () => {
  it("keeps a deterministic placeholder for missing embedded image targets", async () => {
    const document = await importDocxToEditorDocument(
      await buildMissingImageDocx(),
    );
    const imageRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunImage(run),
    )!;
    const image = getRunImage(imageRun)!;
    expect(image).toMatchObject({
      src: "",
      missing: true,
      width: 100,
      height: 50,
      alt: "missing alt",
    });
    expect(image.linkedSrc).toBeUndefined();

    const drawRect = vi.spyOn(OasisPdfWriter.prototype, "drawRect");
    const drawLine = vi.spyOn(OasisPdfWriter.prototype, "drawLine");
    await (await exportEditorDocumentToPdfBlob(document)).arrayBuffer();
    expect(drawRect.mock.calls.some((call) => call[1].fill === "#f1f5f9")).toBe(
      true,
    );
    expect(drawLine).toHaveBeenCalled();
    drawRect.mockRestore();
    drawLine.mockRestore();

    const exported = await exportEditorDocumentToDocx(document);
    expect(exported.byteLength).toBeGreaterThan(0);
  });
});
