import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { getRunTextBox, getDocumentParagraphs } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  createEditorDocument,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  createInkShapeFromStrokes,
  insertInkShapeAtSelection,
} from "@/core/commands/shape.js";

async function buildFreeformDocx(docPrName = "Freeform"): Promise<ArrayBuffer> {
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
      <wp:docPr id="3" name="${docPrName}"/>
      <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
        <wps:wsp>
          <wps:cNvSpPr/>
          <wps:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="476250"/></a:xfrm>
            <a:custGeom>
              <a:avLst/>
              <a:gdLst><a:gd name="mid" fmla="val 476250"/></a:gdLst>
              <a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/>
              <a:pathLst>
                <a:path w="952500" h="476250">
                  <a:moveTo><a:pt x="0" y="0"/></a:moveTo>
                  <a:lnTo><a:pt x="mid" y="0"/></a:lnTo>
                  <a:lnTo><a:pt x="mid" y="mid"/></a:lnTo>
                  <a:close/>
                </a:path>
                <a:path w="952500" h="476250" fill="none">
                  <a:moveTo><a:pt x="0" y="0"/></a:moveTo>
                  <a:cubicBezTo><a:pt x="952500" y="0"/><a:pt x="952500" y="476250"/><a:pt x="0" y="476250"/></a:cubicBezTo>
                </a:path>
              </a:pathLst>
            </a:custGeom>
            <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
            <a:ln w="19050"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>
          </wps:spPr>
        </wps:wsp>
      </a:graphicData></a:graphic>
    </wp:inline>
  </w:drawing></w:r></w:p><w:sectPr/></w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function firstTextBox(document: Awaited<ReturnType<typeof importDocxToEditorDocument>>) {
  return getRunTextBox(
    getDocumentParagraphs(document)[0]!.runs.find((run) => getRunTextBox(run))!,
  )!;
}

describe("DOCX custom geometry and freehand ink shapes", () => {
  it("imports, renders-model and round-trips a:custGeom paths and guides", async () => {
    const document = await importDocxToEditorDocument(await buildFreeformDocx());
    const freeform = firstTextBox(document).shape?.freeform;
    expect(freeform?.width).toBe(100);
    expect(freeform?.height).toBe(50);
    expect(freeform?.paths).toHaveLength(2);
    expect(freeform?.paths[0]).toEqual({
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 50, y: 50 },
      ],
      closed: true,
    });
    expect(freeform?.paths[1]?.fill).toBe(false);
    expect(freeform?.paths[1]?.points.length).toBeGreaterThan(4);
    expect(
      freeform?.paths[1]?.points.every(
        (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
      ),
    ).toBe(true);

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("<a:custGeom>");
    expect(xml).toContain("<a:pathLst>");
    expect(xml).toContain('<a:path w="952500" h="476250">');
    expect(xml).toContain('<a:path w="952500" h="476250" fill="none">');
    expect(xml).toContain("<a:close/>");

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedFreeform = firstTextBox(reopened).shape?.freeform;
    expect(reopenedFreeform?.paths).toHaveLength(2);
    expect(reopenedFreeform?.paths[0]?.closed).toBe(true);
    expect(reopenedFreeform?.paths[1]?.fill).toBe(false);
  });

  it("recognizes WordCraft ink names and round-trips them", async () => {
    const document = await importDocxToEditorDocument(
      await buildFreeformDocx("Ink Pen 3 #12"),
    );
    expect(firstTextBox(document).shape?.freeform?.ink).toEqual({
      tool: "pen",
      order: 12,
    });
    const exported = await exportEditorDocumentToDocx(document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toContain('name="Ink Pen 3 #12"');
    expect(xml).toContain('fill="none"');
  });

  it("converts freehand strokes to an authored ink freeform shape", async () => {
    const shape = createInkShapeFromStrokes(
      [
        {
          points: [
            { x: 10, y: 10 },
            { x: 30, y: 20 },
            { x: 50, y: 15 },
          ],
          tool: "highlighter",
          order: 2,
        },
      ],
      { width: 80, height: 40, padding: 4, color: "#FF0000", widthPt: 3 },
    )!;
    expect(shape.shape?.freeform?.ink).toEqual({
      tool: "highlighter",
      order: 2,
    });
    expect(shape.shape?.freeform?.paths[0]).toMatchObject({
      fill: false,
      points: [
        { x: 4, y: 4 },
        { x: 40, y: 36 },
        { x: 76, y: 20 },
      ],
    });

    const base = createEditorStateFromDocument(
      createEditorDocument([
        {
          id: "p",
          type: "paragraph",
          runs: [{ id: "r", kind: "text", text: "Ink" }],
        },
      ]),
    );
    const inserted = insertInkShapeAtSelection(base, [
      {
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 10 },
        ],
        order: 2,
      },
    ]);
    expect(inserted).not.toBe(base);
    const exported = await exportEditorDocumentToDocx(inserted.document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toContain("<a:custGeom>");
    expect(xml).toMatch(/name="Ink Pen \d+ #2"/);
    expect(xml).not.toContain("<a:solidFill><a:srgbClr val=\"#");
  });
});
