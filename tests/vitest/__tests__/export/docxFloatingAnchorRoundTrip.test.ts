/**
 * OT-07 DOCX round-trip for floating picture anchors: a synthetic `wp:anchor`
 * image with locked/behindDoc/layoutInCell/allowOverlap/relativeHeight/dist*
 * and page/margin-relative offsets must survive import -> export -> import
 * with the same model fields (semantic XML equivalence, not byte identity).
 * Imported effect extents are not modelled; export writes zeroes, so the
 * round-trip asserts geometry fields only.
 */
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { getRunImage, getDocumentParagraphs } from "@/core/model.js";
import type { EditorImageRunData } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function buildAnchoredDocx(): Promise<ArrayBuffer> {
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
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:anchor distT="22860" distB="45720" distL="114300" distR="68580" simplePos="0" relativeHeight="42" behindDoc="1" locked="1" layoutInCell="0" allowOverlap="0">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page"><wp:posOffset>914400</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="margin"><wp:posOffset>457200</wp:posOffset></wp:positionV>
            <wp:extent cx="1714500" cy="857250"/>
            <wp:effectExtent l="9525" t="9525" r="19050" b="19050"/>
            <wp:wrapSquare wrapText="largest"/>
            <wp:docPr id="7" name="Anchored Picture"/>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr><pic:cNvPr id="0" name="Anchored Picture"/><pic:cNvPicPr/></pic:nvPicPr>
                  <pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="1714500" cy="857250"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
      <w:r><w:t>body text</w:t></w:r>
    </w:p>
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
  </w:body>
</w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function findImage(
  document: Awaited<ReturnType<typeof importDocxToEditorDocument>>,
): EditorImageRunData {
  for (const paragraph of getDocumentParagraphs(document)) {
    for (const run of paragraph.runs) {
      const image = getRunImage(run);
      if (image) return image;
    }
  }
  throw new Error("no image run imported");
}

describe("DOCX floating anchor round-trip (OT-07)", () => {
  it("imports wp:anchor metadata into the floating model", async () => {
    const image = findImage(
      await importDocxToEditorDocument(await buildAnchoredDocx()),
    );
    const floating = image.floating!;
    expect(floating).toBeDefined();
    expect(floating.locked).toBe(true);
    expect(floating.behindDoc).toBe(true);
    expect(floating.layoutInCell).toBe(false);
    expect(floating.allowOverlap).toBe(false);
    expect(floating.relativeHeight).toBe(42);
    expect(floating.wrap).toBe("square");
    expect(floating.wrapText).toBe("largest");
    expect(floating.positionH).toEqual({
      relativeFrom: "page",
      offset: 914400,
    });
    expect(floating.positionV).toEqual({
      relativeFrom: "margin",
      offset: 457200,
    });
    expect(image.width).toBeCloseTo(180, 5);
    expect(image.height).toBeCloseTo(90, 5);
  });

  it("preserves anchor fields and geometry through export and re-import", async () => {
    const document = await importDocxToEditorDocument(
      await buildAnchoredDocx(),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const xml =
      (await (
        await JSZip.loadAsync(exported)
      )
        .file("word/document.xml")
        ?.async("string")) ?? "";
    expect(xml).toContain('relativeHeight="42"');
    expect(xml).toContain('behindDoc="1"');
    expect(xml).toContain('locked="1"');
    expect(xml).toContain('layoutInCell="0"');
    expect(xml).toContain('allowOverlap="0"');
    expect(xml).toContain(
      '<wp:positionH relativeFrom="page"><wp:posOffset>914400</wp:posOffset></wp:positionH>',
    );

    const reimported = findImage(await importDocxToEditorDocument(exported));
    const floating = reimported.floating!;
    expect(floating.locked).toBe(true);
    expect(floating.behindDoc).toBe(true);
    expect(floating.layoutInCell).toBe(false);
    expect(floating.allowOverlap).toBe(false);
    expect(floating.relativeHeight).toBe(42);
    expect(floating.wrap).toBe("square");
    expect(floating.positionH?.relativeFrom).toBe("page");
    expect(floating.positionH?.offset).toBeCloseTo(914400, 0);
    expect(floating.positionV?.relativeFrom).toBe("margin");
    expect(floating.positionV?.offset).toBeCloseTo(457200, 0);
    expect(reimported.width).toBeCloseTo(180, 1);
    expect(reimported.height).toBeCloseTo(90, 1);
    // Distances round-trip in EMU as authored (2.4/4.8/12/7.2 px at 9525 EMU/px).
    expect(floating.distT).toBeCloseTo(22860, 0);
    expect(floating.distL).toBeCloseTo(114300, 0);
    expect(EMU_PER_PX).toBe(9525);
  });
});
