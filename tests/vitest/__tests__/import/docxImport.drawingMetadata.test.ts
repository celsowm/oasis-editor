import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { getRunImage, getRunTextBox } from "@/core/model.js";
import type { EditorTextRun } from "@/core/model.js";
import { getDocumentParagraphs } from "./docxTestHelpers.js";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
  xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"
  xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative"`;

async function buildDocx(
  bodyXml: string,
  relsXml: string,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${NS}><w:body>${bodyXml}
<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>
</w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relsXml}</Relationships>`,
  );
  zip.file("word/media/image1.png", TINY_PNG_BASE64, { base64: true });
  return zip.generateAsync({ type: "arraybuffer" });
}

function imageGraphic(): string {
  return `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>
    <pic:nvPicPr><pic:cNvPr id="0" name="image1.png"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="476250"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
  </pic:pic></a:graphicData></a:graphic>`;
}

function anchorPicture(options: {
  docPr: string;
  tail?: string;
  wrapRun?: string;
}): string {
  const open = options.wrapRun ? `<w:hyperlink r:id="${options.wrapRun}">` : "";
  const close = options.wrapRun ? "</w:hyperlink>" : "";
  return `<w:p>${open}<w:r><w:rPr><w:noProof/></w:rPr><w:drawing>
<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
  <wp:simplePos x="0" y="0"/>
  <wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH>
  <wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>
  <wp:extent cx="952500" cy="476250"/>
  <wp:effectExtent l="0" t="0" r="0" b="0"/>
  <wp:wrapSquare wrapText="bothSides"/>
  ${options.docPr}
  ${imageGraphic()}
  ${options.tail ?? ""}
</wp:anchor></w:drawing></w:r>${close}</w:p>`;
}

const IMAGE_REL = `<Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>`;
const LINK_REL = `<Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/pic" TargetMode="External"/>`;

function findImageRun(document: Awaited<ReturnType<typeof importDocxToEditorDocument>>): EditorTextRun {
  for (const paragraph of getDocumentParagraphs(document)) {
    for (const run of paragraph.runs) {
      if (getRunImage(run)) return run;
    }
  }
  throw new Error("no image run");
}

describe("DOCX import/export: drawing metadata", () => {
  it("imports hidden, decorative, direct hyperlink and relative sizes on a picture", async () => {
    const docPr = `<wp:docPr id="1" name="Picture 1" descr="Alt" hidden="1">
      <a:hlinkClick r:id="rIdLink"/>
      <a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative val="1"/></a:ext></a:extLst>
    </wp:docPr>`;
    const tail = `<wp14:sizeRelH relativeFrom="margin"><wp14:pctWidth>50000</wp14:pctWidth></wp14:sizeRelH>
      <wp14:sizeRelV relativeFrom="page"><wp14:pctHeight>100000</wp14:pctHeight></wp14:sizeRelV>`;
    const docx = await buildDocx(
      anchorPicture({ docPr, tail }),
      IMAGE_REL + LINK_REL,
    );
    const document = await importDocxToEditorDocument(docx);
    const image = getRunImage(findImageRun(document))!;

    expect(image.width).toBe(100);
    expect(image.height).toBe(50);
    expect(image.hidden).toBe(true);
    expect(image.decorative).toBe(true);
    expect(image.hyperlink).toBe("https://example.com/pic");
    expect(image.relativeWidth).toEqual({ from: "margin", pct: 50000 });
    expect(image.relativeHeight).toEqual({ from: "page", pct: 100000 });
  });

  it("exports picture metadata and reimports it", async () => {
    const docPr = `<wp:docPr id="1" name="Picture 1" descr="Alt" hidden="1">
      <a:hlinkClick r:id="rIdLink"/>
      <a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative val="1"/></a:ext></a:extLst>
    </wp:docPr>`;
    const tail = `<wp14:sizeRelH relativeFrom="insideMargin"><wp14:pctWidth>25000</wp14:pctWidth></wp14:sizeRelH>
      <wp14:sizeRelV relativeFrom="bottomMargin"><wp14:pctHeight>5000</wp14:pctHeight></wp14:sizeRelV>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(anchorPicture({ docPr, tail }), IMAGE_REL + LINK_REL),
    );
    const buffer = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(buffer);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const rels =
      (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";

    expect(xml).toMatch(/<wp:docPr[^>]* hidden="1"[^>]*>/);
    expect(xml).toMatch(
      /<wp:docPr id="\d+" name="Picture" descr="Alt" title="Alt" hidden="1"><a:hlinkClick r:id="rIdLink1"\/><a:extLst><a:ext uri="\{C183D7F6-B498-43B3-948B-1728B52AA6E4\}"><adec:decorative xmlns:adec="http:\/\/schemas\.microsoft\.com\/office\/drawing\/2017\/decorative" val="1"\/><\/a:ext><\/a:extLst><\/wp:docPr>/,
    );
    expect(xml).toContain(
      '</a:graphic><wp14:sizeRelH relativeFrom="insideMargin"><wp14:pctWidth>25000</wp14:pctWidth></wp14:sizeRelH><wp14:sizeRelV relativeFrom="bottomMargin"><wp14:pctHeight>5000</wp14:pctHeight></wp14:sizeRelV></wp:anchor>',
    );
    expect(rels).toContain(
      'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/pic" TargetMode="External"',
    );

    const reimported = await importDocxToEditorDocument(buffer);
    const image = getRunImage(findImageRun(reimported))!;
    expect(image).toMatchObject({
      hidden: true,
      decorative: true,
      hyperlink: "https://example.com/pic",
      relativeWidth: { from: "insideMargin", pct: 25000 },
      relativeHeight: { from: "bottomMargin", pct: 5000 },
    });
  });

  it("ignores drawing links that are internal or of the wrong relationship type", async () => {
    const docPr = `<wp:docPr id="1" name="Picture 1"><a:hlinkClick r:id="rIdBad"/></wp:docPr>`;
    const rels =
      IMAGE_REL +
      `<Relationship Id="rIdBad" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/not-a-link" TargetMode="External"/>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(anchorPicture({ docPr }), rels),
    );
    expect(getRunImage(findImageRun(document))!.hyperlink).toBeUndefined();
  });

  it("does not turn a non-external hyperlink relationship into a drawing link", async () => {
    const docPr = `<wp:docPr id="1" name="Picture 1"><a:hlinkClick r:id="rIdLink"/></wp:docPr>`;
    const rels =
      IMAGE_REL +
      `<Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/internal"/>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(anchorPicture({ docPr }), rels),
    );
    expect(getRunImage(findImageRun(document))!.hyperlink).toBeUndefined();
  });

  it("prefers an enclosing w:hyperlink over the drawing's own link", async () => {
    const docPr = `<wp:docPr id="1" name="Picture 1"><a:hlinkClick r:id="rIdLink"/></wp:docPr>`;
    const rels =
      IMAGE_REL +
      LINK_REL +
      `<Relationship Id="rIdWrap" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/wrap" TargetMode="External"/>`;
    const body = anchorPicture({
      docPr,
      wrapRun: "rIdWrap",
    });
    const document = await importDocxToEditorDocument(await buildDocx(body, rels));
    const run = findImageRun(document);
    expect(run.styles?.link).toBe("https://example.com/wrap");
    expect(getRunImage(run)!.hyperlink).toBeUndefined();

    const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
    const xml = await zip.file("word/document.xml")?.async("string");
    expect(xml).toContain('<a:hlinkClick r:id="rIdLink1"/>');
    expect(xml).toContain('<w:hyperlink r:id="rIdLink1">');
  });

  it("never puts a direct href on a drawing when the run link is an anchor", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        styles: { link: "#Chapter1" },
        image: {
          src: "data:image/png;base64," + TINY_PNG_BASE64,
          width: 100,
          height: 50,
          hyperlink: "https://example.com/ignored",
        },
      },
    ]);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(createEditorDocument([paragraph])),
    );
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const rels =
      (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";
    expect(xml).toContain('<w:hyperlink w:anchor="Chapter1">');
    expect(xml).not.toContain("a:hlinkClick");
    expect(rels).not.toContain("ignored");
  });

  it("round-trips text box metadata, relative sizes and text warp", async () => {
    const docPr = `<wp:docPr id="7" name="Box 1" hidden="1">
      <a:hlinkClick r:id="rIdLink"/>
      <a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative val="1"/></a:ext></a:extLst>
    </wp:docPr>`;
    const body = `<w:p><w:r><w:drawing>
<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="3" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
  <wp:simplePos x="0" y="0"/>
  <wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH>
  <wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>
  <wp:extent cx="1905000" cy="952500"/>
  <wp:effectExtent l="0" t="0" r="0" b="0"/>
  <wp:wrapSquare wrapText="bothSides"/>
  ${docPr}
  <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
    <wps:wsp>
      <wps:cNvSpPr txBox="1"/>
      <wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>
      <wps:txbx><w:txbxContent><w:p><w:r><w:t>inside</w:t></w:r></w:p></w:txbxContent></wps:txbx>
      <wps:bodyPr rot="0" vert="horz" wrap="square" anchor="t"><a:prstTxWarp prst="textArchUp"><a:avLst><a:gd name="adj1" fmla="val -500"/><a:gd name="bad-name" fmla="val 10"/><a:gd name="adj1" fmla="val 999999999"/></a:avLst></a:prstTxWarp><a:spAutoFit/></wps:bodyPr>
    </wps:wsp>
  </a:graphicData></a:graphic>
  <wp14:sizeRelH relativeFrom="page"><wp14:pctWidth>30000</wp14:pctWidth></wp14:sizeRelH>
</wp:anchor></w:drawing></w:r></w:p>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(body, IMAGE_REL + LINK_REL),
    );
    const run = getDocumentParagraphs(document)
      .flatMap((p) => p.runs)
      .find((r) => getRunTextBox(r))!;
    const textBox = getRunTextBox(run)!;
    expect(textBox).toMatchObject({
      hidden: true,
      decorative: true,
      hyperlink: "https://example.com/pic",
      relativeWidth: { from: "page", pct: 30000 },
      textWarp: {
        preset: "textArchUp",
        adjustments: { adj1: 100_000_000 },
      },
    });

    const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('hidden="1"');
    expect(xml).toContain(
      '<a:prstTxWarp prst="textArchUp"><a:avLst><a:gd name="adj1" fmla="val 100000000"/></a:avLst></a:prstTxWarp><a:spAutoFit/>',
    );
    expect(xml).toContain(
      '<wp14:sizeRelH relativeFrom="page"><wp14:pctWidth>30000</wp14:pctWidth></wp14:sizeRelH></wp:anchor>',
    );
    expect(xml).toContain("<a:hlinkClick");
  });

  it("drops an unknown text warp preset", async () => {
    const body = `<w:p><w:r><w:drawing>
<wp:inline distT="0" distB="0" distL="0" distR="0">
  <wp:extent cx="1905000" cy="952500"/>
  <wp:docPr id="8" name="Box 2"/>
  <a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
    <wps:wsp><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>
      <wps:txbx><w:txbxContent><w:p><w:r><w:t>x</w:t></w:r></w:p></w:txbxContent></wps:txbx>
      <wps:bodyPr><a:prstTxWarp prst="textBogus"><a:avLst><a:gd name="adj1" fmla="val 1"/></a:avLst></a:prstTxWarp></wps:bodyPr>
    </wps:wsp>
  </a:graphicData></a:graphic>
</wp:inline></w:drawing></w:r></w:p>`;
    const document = await importDocxToEditorDocument(
      await buildDocx(body, IMAGE_REL),
    );
    const run = getDocumentParagraphs(document)
      .flatMap((p) => p.runs)
      .find((r) => getRunTextBox(r))!;
    expect(getRunTextBox(run)!.textWarp).toBeUndefined();
  });
});
