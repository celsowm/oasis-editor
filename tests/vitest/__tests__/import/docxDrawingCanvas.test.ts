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
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WPC =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const WPG = "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const LC = "http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas";

function anchor(
  cx: number,
  cy: number,
  graphicXml: string,
  docPrName = "Canvas 1",
  graphicUri?: string,
): string {
  return `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/><wp:docPr id="1" name="${docPrName}"/><a:graphic><a:graphicData uri="${graphicUri ?? WPC}">${graphicXml}</a:graphicData></a:graphic></wp:anchor>`;
}

async function packageDocx(
  body: string,
  relsXml = "",
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:r="${R}" xmlns:wps="${WPS}" xmlns:wpg="${WPG}" xmlns:wpc="${WPC}" xmlns:pic="${PIC}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  if (relsXml) {
    zip.file("word/_rels/document.xml.rels", relsXml);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("Drawing canvas (wpc:wpc)", () => {
  it("imports canvas with solid bg fill, outline, and unscaled members", async () => {
    const canvas = `
      <wpc:wpc>
        <wpc:bg><a:solidFill><a:srgbClr val="F0F4FF"/></a:solidFill></wpc:bg>
        <wpc:whole><a:ln w="19050"><a:solidFill><a:srgbClr val="204080"/></a:solidFill></a:ln></wpc:whole>
        <wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="254000" y="254000"/><a:ext cx="508000" cy="254000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></wps:spPr><wps:txbx><w:txbxContent><w:p><w:r><w:t>Child</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp>
      </wpc:wpc>
    `;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, canvas)}</w:drawing></w:r></w:p>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.width).toBeCloseTo(267, 1);
    expect(textBox.height).toBeCloseTo(133, 1);
    const group = textBox.group!;
    expect(group.childOffsetX).toBe(0);
    expect(group.childOffsetY).toBe(0);
    expect(group.childExtentX).toBeCloseTo(267, 1);
    expect(group.childExtentY).toBeCloseTo(133, 1);
    expect(group.canvas?.fill).toBe("#F0F4FF");
    expect(group.canvas?.stroke).toBe("#204080");
    expect(group.canvas?.strokeWidthPt).toBeCloseTo(1.5, 2);
    expect(group.children).toHaveLength(1);
    const child = group.children[0]!;
    expect(child.offsetX).toBeCloseTo(26.667, 1);
    expect(child.offsetY).toBeCloseTo(26.667, 1);
    expect(child.data.width).toBeCloseTo(53.333, 1);
    expect(child.data.height).toBeCloseTo(26.667, 1);
    expect(child.data.shape?.fill).toBe("#FF0000");
    expect(child.data.blocks[0]).toMatchObject({ type: "paragraph" });

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toMatch(/<wpc:wpc[\s>]/);
    expect(xml).toContain("<wpc:bg>");
    expect(xml).toContain('val="F0F4FF"');
    expect(xml).toContain("<wpc:whole>");
    expect(xml).toContain('val="204080"');
    expect(xml).not.toContain("<wpg:grpSpPr");
    expect(xml).toContain("<wps:wsp");
    expect(xml).toContain(">Child<");

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.group?.canvas?.fill).toBe("#F0F4FF");
    expect(reopenedBox.group?.canvas?.stroke).toBe("#204080");
    expect(reopenedBox.group?.children).toHaveLength(1);

    const pdf = await exportEditorDocumentToPdfBlob(document);
    expect(pdf.size).toBeGreaterThan(100);
  });

  it("imports empty canvas with noFill bg and no outline", async () => {
    const canvas = `
      <wpc:wpc>
        <wpc:bg><a:noFill/></wpc:bg>
        <wpc:whole><a:noFill/></wpc:whole>
      </wpc:wpc>
    `;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(952500, 476250, canvas)}</w:drawing></w:r></w:p>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.group?.canvas).toEqual({});
    expect(textBox.group?.children).toHaveLength(0);
    expect(textBox.group?.childExtentX).toBeCloseTo(100, 1);
    expect(textBox.group?.childExtentY).toBeCloseTo(50, 1);

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wpc:bg><a:noFill/></wpc:bg>");
    expect(xml).toContain("<wpc:whole><a:noFill/></wpc:whole>");
  });

  it("imports canvas with rotated and flipped ext", async () => {
    const canvas = `
      <wpc:wpc>
        <wpc:bg><a:solidFill><a:srgbClr val="F0F4FF"/></a:solidFill></wpc:bg>
        <wpc:whole><a:noFill/></wpc:whole>
        <wpc:extLst><a:ext uri="urn:wordcraft:canvas-xfrm"><a:xfrm rot="1800000" flipH="1"/></a:ext></wpc:extLst>
      </wpc:wpc>
    `;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, canvas)}</w:drawing></w:r></w:p>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.rotation).toBe(30);
    expect(textBox.group?.flipH).toBe(true);
    expect(textBox.group?.flipV).toBeUndefined();

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('<wpc:extLst><a:ext uri="urn:wordcraft:canvas-xfrm"><a:xfrm rot="1800000" flipH="1"/>');
    expect(xml.match(/<wpc:extLst>/g)).toHaveLength(1);

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.rotation).toBe(30);
    expect(reopenedBox.group?.flipH).toBe(true);
  });

  it("exports identity canvas without extLst", async () => {
    const canvas = `
      <wpc:wpc>
        <wpc:bg><a:solidFill><a:srgbClr val="F0F4FF"/></a:solidFill></wpc:bg>
        <wpc:whole><a:noFill/></wpc:whole>
      </wpc:wpc>
    `;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, canvas)}</w:drawing></w:r></w:p>`,
      ),
    );
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).not.toContain("<wpc:extLst>");
  });

  it("imports canvas picture member and round-trips name/alt", async () => {
    const canvas = `
      <wpc:wpc>
        <wpc:bg><a:noFill/></wpc:bg>
        <wpc:whole><a:noFill/></wpc:whole>
        <pic:pic>
          <pic:nvPicPr><pic:cNvPr id="7" name="In the canvas" descr="A logo"/></pic:nvPicPr>
          <pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
          <pic:spPr><a:xfrm><a:off x="254000" y="476250"/><a:ext cx="952500" cy="476250"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
        </pic:pic>
      </wpc:wpc>
    `;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, canvas)}</w:drawing></w:r></w:p>`,
        `<Relationships xmlns="${R}"><Relationship Id="rId1" Type="${R}/image" Target="media/image1.png"/></Relationships>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    const group = textBox.group!;
    expect(group.children).toHaveLength(1);
    const pic = group.children[0]!;
    expect(pic.data.name).toBe("In the canvas");
    expect(pic.data.alt).toBe("A logo");

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('name="In the canvas"');
    expect(xml).toContain('descr="A logo"');

    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.group?.children).toHaveLength(1);
    expect(reopenedBox.group?.children[0]!.data.name).toBe("In the canvas");
    expect(reopenedBox.group?.children[0]!.data.alt).toBe("A logo");
  });
});

describe("Locked canvas (lc:lockedCanvas)", () => {
  const OVAL = `<a:sp><a:nvSpPr><a:cNvPr id="2" name="Oval 2"/><a:cNvSpPr/></a:nvSpPr><a:spPr><a:xfrm><a:off x="127000" y="127000"/><a:ext cx="1270000" cy="635000"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFF66"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></a:spPr></a:sp>`;

  const WORD_ART = `<a:grpSp><a:nvGrpSpPr><a:cNvPr id="3" name="Group 3"/><a:cNvGrpSpPr/></a:nvGrpSpPr><a:grpSpPr><a:xfrm><a:off x="1397000" y="762000"/><a:ext cx="1270000" cy="635000"/><a:chOff x="0" y="0"/><a:chExt cx="2540000" cy="1270000"/></a:xfrm></a:grpSpPr><a:sp><a:nvSpPr><a:cNvPr id="4" name="Rectangle 4"/><a:cNvSpPr/></a:nvSpPr><a:spPr><a:xfrm><a:off x="254000" y="254000"/><a:ext cx="508000" cy="254000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></a:spPr><a:txSp><a:txBody><a:bodyPr wrap="square"><a:prstTxWarp prst="textChevron"><a:avLst/></a:prstTxWarp><a:spAutoFit/></a:bodyPr><a:lstStyle><a:lvl1pPr><a:defRPr sz="1400"/></a:lvl1pPr></a:lstStyle><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="3200" b="1" cap="all"><a:ln w="9525"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></a:ln><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:effectLst><a:reflection blurRad="12700" stA="28000" endPos="45000" dist="1000" dir="5400000"/></a:effectLst><a:latin typeface="Corsiva Stand-in"/></a:rPr><a:t>Young</a:t></a:r></a:p><a:p><a:r><a:rPr lang="en-US"/><a:t>keepers</a:t></a:r></a:p><a:p><a:endParaRPr lang="en-US" sz="1000"/></a:p></a:txBody><a:useSpRect/></a:txSp></a:sp></a:grpSp>`;

  const PICTURE = `<a:pic><a:nvPicPr><a:cNvPr id="5" name="Picture 5" descr="A logo"/><a:cNvPicPr/></a:nvPicPr><a:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:spPr><a:xfrm><a:off x="127000" y="762000"/><a:ext cx="635000" cy="635000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></a:spPr></a:pic>`;

  const LINE = `<a:cxnSp><a:nvCxnSpPr><a:cNvPr id="6" name="Line 6"/><a:cNvCxnSpPr><a:stCxn id="2" idx="0"/></a:cNvCxnSpPr></a:nvCxnSpPr><a:spPr><a:xfrm><a:off x="127000" y="1143000"/><a:ext cx="2540000" cy="0"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:ln></a:spPr></a:cxnSp>`;

  function lockedCanvasDrawing(members: string): string {
    return `
      <lc:lockedCanvas xmlns:lc="${LC}">
        <a:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2540000" cy="1270000"/><a:chOff x="127000" y="127000"/><a:chExt cx="2540000" cy="1270000"/></a:xfrm></a:grpSpPr>
        ${members}
      </lc:lockedCanvas>
    `;
  }

  it("imports locked canvas as a group with 4 members", async () => {
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, lockedCanvasDrawing([OVAL, WORD_ART, PICTURE, LINE].join("")), "Object 1", LC)}</w:drawing></w:r></w:p>`,
        `<Relationships xmlns="${R}"><Relationship Id="rId1" Type="${R}/image" Target="media/image1.png"/></Relationships>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.width).toBeCloseTo(267, 1);
    expect(textBox.height).toBeCloseTo(133, 1);
    const group = textBox.group!;
    expect(group.children).toHaveLength(4);

    // Raw child offsets are the EMU off values in px (not relative to chOff;
    // the renderer subtracts chOff at paint time).
    const offsets = group.children.map((c) => [c.offsetX, c.offsetY]);
    expect(offsets[0][0]).toBeCloseTo(13.333, 1); // 127000 EMU
    expect(offsets[0][1]).toBeCloseTo(13.333, 1);
    expect(offsets[1][0]).toBeCloseTo(146.667, 1); // 1397000 EMU
    expect(offsets[1][1]).toBeCloseTo(80, 1); // 762000 EMU
    expect(offsets[2][0]).toBeCloseTo(13.333, 1); // 127000 EMU
    expect(offsets[2][1]).toBeCloseTo(80, 1); // 762000 EMU
    expect(offsets[3][0]).toBeCloseTo(13.333, 1); // 127000 EMU
    expect(offsets[3][1]).toBeCloseTo(120, 1); // 1143000 EMU

    const [oval, art, picture, line] = group.children;
    expect(oval.data.shape?.preset).toBe("ellipse");
    expect(oval.data.shape?.fill).toBe("#FFFF66");
    expect(oval.data.shape?.borderColor).toBe("#000000");
    expect(oval.data.shape?.borderWidthPt).toBeCloseTo(1, 2);
    expect(oval.data.width).toBeCloseTo(133.333, 1);
    expect(oval.data.height).toBeCloseTo(66.667, 1);

    expect(art.data.group).toBeDefined(); // nested group retained
    const nested = art.data.group!;
    expect(nested.children).toHaveLength(1);

    expect(picture.data.name).toBe("Picture 5");
    expect(picture.data.alt).toBe("A logo");
    expect(picture.data.width).toBeCloseTo(66.667, 1);
    expect(picture.data.height).toBeCloseTo(66.667, 1);

    expect(line.data.shape?.borderColor).toBe("#0000FF");

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wpg:wgp");
    expect(xml).toContain("<wpg:grpSp");
    expect(xml).toContain("<wps:wsp");
    const pdf = await exportEditorDocumentToPdfBlob(document);
    expect(pdf.size).toBeGreaterThan(100);
  });

  it("imports locked canvas text shape with paragraph defaults", async () => {
    const text = `<a:txSp><a:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr sz="1400" i="1"/></a:lvl1pPr><a:lvl2pPr><a:defRPr sz="2000"/></a:lvl2pPr></a:lstStyle><a:p><a:pPr><a:defRPr sz="3200"/></a:pPr><a:r><a:rPr lang="en-US"/><a:t>Own</a:t></a:r></a:p><a:p><a:pPr lvl="1"/><a:r><a:rPr lang="en-US"/><a:t>Level</a:t></a:r></a:p><a:p><a:r><a:rPr lang="en-US"/><a:t>First</a:t></a:r></a:p></a:txBody><a:useSpRect/><a:xfrm><a:off x="635000" y="381000"/><a:ext cx="1270000" cy="508000"/></a:xfrm></a:txSp>`;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, lockedCanvasDrawing(text), undefined, LC)}</w:drawing></w:r></w:p>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    const group = textBox.group!;
    expect(group.children).toHaveLength(1);
    const child = group.children[0]!;
    // Raw offset (635000, 381000) EMU relative to canvas, minus chOff (127000,127000) = (508000, 254000) EMU = (53.333, 26.667) px.
    // But the group's chOff is (13.333, 13.333), and child offset is relative to canvas origin: (66.667, 40).
    expect(child.offsetX).toBeCloseTo(66.667, 1);
    expect(child.offsetY).toBeCloseTo(40, 1);
    expect(child.data.width).toBeCloseTo(133.333, 1);
    expect(child.data.height).toBeCloseTo(53.333, 1);
    expect(child.data.blocks).toHaveLength(3);
    const texts = child.data.blocks.map(
      (b) => b.type === "paragraph" ? b.runs.map((r) => r.text).join("") : "",
    );
    expect(texts).toEqual(["Own", "Level", "First"]);
  });

  it("imports locked canvas paragraph level/list defaults", async () => {
    const text = `<a:txSp><a:txBody><a:bodyPr/><a:lstStyle><a:defPPr algn="r"><a:defRPr sz="1600" b="1"/></a:defPPr><a:lvl2pPr algn="ctr"/></a:lstStyle><a:p><a:r><a:rPr lang="en-US" b="0"/><a:t>Plain</a:t></a:r></a:p><a:p><a:pPr lvl="1"/><a:r><a:rPr lang="en-US"/><a:t>Centred</a:t></a:r></a:p><a:p><a:pPr lvl="1" algn="l"/><a:r><a:rPr lang="en-US"/><a:t>Own</a:t></a:r></a:p></a:txBody><a:useSpRect/><a:xfrm><a:off x="635000" y="381000"/><a:ext cx="1270000" cy="508000"/></a:xfrm></a:txSp>`;
    const document = await importDocxToEditorDocument(
      await packageDocx(
        `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, lockedCanvasDrawing(text), undefined, LC)}</w:drawing></w:r></w:p>`,
      ),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    const group = textBox.group!;
    const child = group.children[0]!;
    expect(child.data.blocks).toHaveLength(3);
    const aligns = child.data.blocks.map((b) => {
      if (b.type !== "paragraph") return null;
      // pPr/jc alignment is not stored on EditorParagraphNode directly; check runs instead.
      return b.runs[0]?.styles?.bold;
    });
    // First run: b=0 from run props, list default b=1 -> bold off.
    expect(aligns[0]).toBe(false);
    // Second: level 2, list default b=1 -> bold on.
    expect(aligns[1]).toBe(true);
    // Third: level 1 with own algn=l, list default b=1 -> bold on.
    expect(aligns[2]).toBe(true);
  });

  it("handles hostile locked canvas inputs without throwing", async () => {
    const deep = `<a:grpSp><a:grpSpPr/>`.repeat(40) + OVAL + `</a:grpSp>`.repeat(40);
    const odd = `<a:sp><a:spPr/><a:txSp><a:txBody><a:p/><a:p><a:r><a:rPr sz="99999999999" baseline="x"/><a:t>x</a:t></a:r><a:br/><a:fld><a:t>f</a:t></a:fld></a:p></a:txBody></a:txSp></a:sp><a:pic/><a:cxnSp/><a:graphicFrame/>`;
    for (const canvas of ["", deep, odd]) {
      const document = await importDocxToEditorDocument(
        await packageDocx(
          `<w:p><w:r><w:drawing>${anchor(2540000, 1270000, lockedCanvasDrawing(canvas), undefined, LC)}</w:drawing></w:r></w:p>`,
        ),
      );
      const exported = await exportEditorDocumentToDocx(document);
      expect(exported).toBeInstanceOf(ArrayBuffer);
      const pdf = await exportEditorDocumentToPdfBlob(document);
      expect(pdf.size).toBeGreaterThan(100);
    }
  });
});
