import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  getDocumentParagraphs,
  getRunImage,
  getRunTextBox,
} from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const V = "urn:schemas-microsoft-com:vml";
const O = "urn:schemas-microsoft-com:office:office";
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function buildDocx(
  body: string,
  withImage = false,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:v="${V}" xmlns:o="${O}"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  if (withImage) {
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${PKG}"><Relationship Id="rIdImg" Type="${R}/image" Target="media/image1.png"/></Relationships>`,
    );
    zip.file("word/media/image1.png", PNG_BASE64, { base64: true });
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

async function documentXml(buffer: ArrayBuffer): Promise<string> {
  return (
    (await (
      await JSZip.loadAsync(buffer)
    )
      .file("word/document.xml")!
      .async("string")) ?? ""
  );
}

describe("legacy VML import and canonical DrawingML conversion", () => {
  it("imports anchored VML pictures with position, wrap, stacking and rotation", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:shape id="Legacy Pic" alt="legacy anchored" type="#_x0000_t75" style="position:absolute;margin-left:36pt;margin-top:18pt;width:72pt;height:36pt;rotation:30;z-index:-2;mso-position-horizontal-relative:page;mso-position-vertical-relative:page"><v:imagedata r:id="rIdImg"/></v:shape></w:pict></w:r></w:p>`,
      true,
    );
    const document = await importDocxToEditorDocument(docx);
    const imageRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunImage(run),
    )!;
    const image = getRunImage(imageRun)!;
    expect(image).toMatchObject({
      width: 96,
      height: 48,
      alt: "legacy anchored",
      rotation: 30,
    });
    expect(image.floating).toMatchObject({
      type: "floating",
      behindDoc: true,
      wrap: "none",
      relativeHeight: 0,
      positionH: { relativeFrom: "page", offset: 457200 },
      positionV: { relativeFrom: "page", offset: 228600 },
    });

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    expect(xml).toContain("<wp:anchor");
    expect(xml).toContain('behindDoc="1"');
    expect(xml).toContain("<wp:wrapNone/>");
    expect(xml).not.toContain("<w:pict");
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedImage = getRunImage(
      getDocumentParagraphs(reopened)[0]!.runs.find((run) => getRunImage(run))!,
    )!;
    expect(reopenedImage.floating).toMatchObject({
      behindDoc: true,
      wrap: "none",
      positionH: { relativeFrom: "page", offset: 457200 },
      positionV: { relativeFrom: "page", offset: 228600 },
    });
  });

  it("imports independent VML text boxes and exports them as editable DrawingML shapes", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:shape id="LegacyBox" alt="legacy box" style="position:absolute;margin-left:12pt;margin-top:6pt;width:120pt;height:60pt;z-index:2;mso-position-horizontal-relative:margin;mso-position-vertical-relative:page" fillcolor="#ffeeaa" strokecolor="#112233" strokeweight="1.5pt"><v:textbox inset="2mm,3mm,4mm,5mm" style="mso-fit-shape-to-text:t"><w:txbxContent><w:p><w:r><w:t>Legacy inside</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const boxRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunTextBox(run),
    )!;
    const box = getRunTextBox(boxRun)!;
    expect(box.width).toBe(160);
    expect(box.height).toBe(80);
    expect(box.name).toBe("LegacyBox");
    expect(box.alt).toBe("legacy box");
    expect(box.floating).toMatchObject({
      type: "floating",
      behindDoc: false,
      wrap: "square",
      positionH: { relativeFrom: "margin", offset: 152400 },
      positionV: { relativeFrom: "page", offset: 76200 },
    });
    expect(box.shape).toMatchObject({
      preset: "rect",
      fill: "#ffeeaa",
      borderColor: "#112233",
      borderWidthPt: 1.5,
    });
    expect(box.body?.autoFit).toBe(true);
    expect(box.body?.paddingTop).toBe(8);
    expect(box.blocks[0]).toMatchObject({ type: "paragraph" });

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    expect(xml).toContain("<wps:wsp>");
    expect(xml).toContain("Legacy inside");
    expect(xml).not.toContain("<w:pict");
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedRun = getDocumentParagraphs(reopened)[0]!.runs.find((run) =>
      getRunTextBox(run),
    )!;
    expect(reopenedRun).toBeDefined();
    const reopenedBox = getRunTextBox(reopenedRun)!;
    expect(
      reopenedBox.blocks.flatMap((block) =>
        block.type === "paragraph"
          ? block.runs.map((run) => run.text).join("")
          : "",
      ),
    ).toContain("Legacy inside");
  });

  it("imports legacy VML rect shapes and converts them to editable DrawingML", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:rect id="Rect1" alt="legacy rect" style="position:absolute;margin-left:9pt;margin-top:4.5pt;width:120pt;height:60pt" fillcolor="#ffeeaa" strokecolor="#112233" strokeweight="1.5pt"/></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const boxRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunTextBox(run),
    )!;
    const box = getRunTextBox(boxRun)!;
    expect(box).toMatchObject({
      width: 160,
      height: 80,
      name: "Rect1",
      alt: "legacy rect",
      blocks: [],
      shape: {
        preset: "rect",
        fill: "#ffeeaa",
        borderColor: "#112233",
        borderWidthPt: 1.5,
      },
    });
    expect(box.floating).toMatchObject({
      type: "floating",
      positionH: { relativeFrom: "column", offset: 114300 },
      positionV: { relativeFrom: "paragraph", offset: 57150 },
    });

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    expect(xml).toContain("<wps:wsp>");
    expect(xml).toContain('<a:prstGeom prst="rect">');
    expect(xml).toContain('<a:srgbClr val="ffeeaa"/>');
    expect(xml).toContain('<a:srgbClr val="112233"/>');
    expect(xml).not.toContain("<w:pict");
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs.find((run) =>
        getRunTextBox(run),
      )!,
    )!;
    expect(reopenedBox.shape).toMatchObject({
      preset: "rect",
      fill: "#FFEEAA",
      borderColor: "#112233",
      borderWidthPt: 1.5,
    });
  });

  it("imports legacy VML oval and roundrect fills and strokes", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:oval style="width:72pt;height:36pt"><v:fill color="#ff0000"/><v:stroke color="#00ff00" weight="2pt" dashstyle="dash"/></v:oval></w:pict></w:r></w:p>` +
        `<w:p><w:r><w:pict><v:roundrect style="width:48pt;height:24pt"><v:fill color="#00ff00"/></v:roundrect></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const paragraphs = getDocumentParagraphs(document);
    const oval = getRunTextBox(
      paragraphs[0]!.runs.find((run) => getRunTextBox(run))!,
    )!;
    expect(oval.shape).toEqual({
      preset: "ellipse",
      fill: "#ff0000",
      borderColor: "#00ff00",
      borderWidthPt: 2,
      borderDash: "dash",
    });
    const roundRect = getRunTextBox(
      paragraphs[1]!.runs.find((run) => getRunTextBox(run))!,
    )!;
    expect(roundRect.shape).toEqual({
      preset: "roundRect",
      fill: "#00ff00",
    });

    const xml = await documentXml(await exportEditorDocumentToDocx(document));
    expect(xml).toContain('<a:prstGeom prst="ellipse">');
    expect(xml).toContain('<a:prstGeom prst="roundRect">');
    expect(xml).toContain('<a:prstDash val="dash"/>');
  });

  it("keeps unsupported VML shape fills opaque", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:rect style="width:100pt;height:50pt"><v:fill type="gradient" color="#ffffff" color2="#000000"/></v:rect></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const runs = getDocumentParagraphs(document)[0]!.runs;
    expect(runs.some((run) => getRunTextBox(run))).toBe(false);
    expect(runs.some((run) => run.kind === "opaque")).toBe(true);
  });

  it("imports legacy VML freeforms (v:shape with path) as editable custom geometry", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:shape id="Freeform1" alt="legacy freeform" style="position:absolute;margin-left:12pt;margin-top:6pt;width:120pt;height:60pt;z-index:2;mso-position-horizontal-relative:margin;mso-position-vertical-relative:page" fillcolor="#ffeeaa" strokecolor="#112233" strokeweight="1.5pt" coordsize="1000,1000" path="m0,0l500,0l500,500l0,500xe"><v:fill opacity=".5"/><v:stroke opacity=".75"/></v:shape></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const boxRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunTextBox(run),
    )!;
    const box = getRunTextBox(boxRun)!;
    expect(box.width).toBe(160);
    expect(box.height).toBe(80);
    expect(box.name).toBe("Freeform1");
    expect(box.alt).toBe("legacy freeform");
    expect(box.floating).toMatchObject({
      type: "floating",
      behindDoc: false,
      wrap: "square",
      positionH: { relativeFrom: "margin", offset: 152400 },
      positionV: { relativeFrom: "page", offset: 76200 },
    });
    expect(box.shape).toMatchObject({
      fill: "#ffeeaa",
      borderColor: "#112233",
      borderWidthPt: 1.5,
    });
    expect(box.shape?.freeform).toBeDefined();
    expect(box.shape?.freeform?.paths).toHaveLength(1);
    expect(box.shape?.freeform?.paths[0]!.points).toHaveLength(4);
    expect(box.shape?.freeform?.paths[0]!.closed).toBe(true);

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    expect(xml).toContain("<wps:wsp>");
    expect(xml).toContain("<a:custGeom");
    expect(xml).not.toContain("<w:pict");
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs.find((run) =>
        getRunTextBox(run),
      )!,
    )!;
    expect(reopenedBox.shape?.freeform).toBeDefined();
    expect(reopenedBox.shape?.freeform?.paths).toHaveLength(1);
  });

  it("imports legacy VML groups (v:group) as editable grouped shapes", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:group id="Group1" alt="legacy group" style="position:absolute;width:200pt;height:100pt" coordsize="2000,1000" coordorigin="0,0"><v:rect style="left:0;top:0;width:500;height:500" fillcolor="#ff0000"/><v:oval style="left:1000;top:250;width:500;height:500" fillcolor="#00ff00"/></v:group></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const boxRun = getDocumentParagraphs(document)[0]!.runs.find((run) =>
      getRunTextBox(run),
    )!;
    const box = getRunTextBox(boxRun)!;
    expect(box.width).toBe(267);
    expect(box.height).toBe(133);
    expect(box.name).toBe("Group1");
    expect(box.alt).toBe("legacy group");
    expect(box.group).toBeDefined();
    expect(box.group!.children).toHaveLength(2);
    expect(box.group!.childExtentX).toBe(267);
    expect(box.group!.childExtentY).toBe(133);

    const child1 = box.group!.children[0]!;
    expect(child1.data.shape?.preset).toBe("rect");
    expect(child1.data.shape?.fill).toBe("#ff0000");
    expect(child1.offsetX).toBe(0);
    expect(child1.offsetY).toBe(0);

    const child2 = box.group!.children[1]!;
    expect(child2.data.shape?.preset).toBe("ellipse");
    expect(child2.data.shape?.fill).toBe("#00ff00");
    expect(child2.offsetX).toBeCloseTo(133.5);
    expect(child2.offsetY).toBeCloseTo(33.25);

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    expect(xml).toContain("<wps:wsp>");
    expect(xml).toContain("<wpg:wgp");
    expect(xml).not.toContain("<w:pict");
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs.find((run) =>
        getRunTextBox(run),
      )!,
    )!;
    expect(reopenedBox.group).toBeDefined();
    expect(reopenedBox.group!.children).toHaveLength(2);
  });

  it("rejects VML freeforms that use formulas (@n in path)", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:shape style="width:100pt;height:50pt" path="m@0,@0l@1000,@0xe"/></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const runs = getDocumentParagraphs(document)[0]!.runs;
    expect(runs.some((run) => getRunTextBox(run))).toBe(false);
    expect(runs.some((run) => run.kind === "opaque")).toBe(true);
  });

  it("rejects VML groups with no drawable members", async () => {
    const docx = await buildDocx(
      `<w:p><w:r><w:pict><v:group style="width:100pt;height:50pt" coordsize="1000,1000"><v:shapetype id="t1" o:spt="202"/></v:group></w:pict></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const runs = getDocumentParagraphs(document)[0]!.runs;
    expect(runs.some((run) => getRunTextBox(run))).toBe(false);
    expect(runs.some((run) => run.kind === "opaque")).toBe(true);
  });
});
