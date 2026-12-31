import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getDocumentParagraphs, getRunTextBox } from "@/core/model.js";
import { createEditorParagraph } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";

const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="${A}" name="Style Theme"><a:themeElements>
<a:clrScheme name="Style Theme">
<a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
<a:dk2><a:srgbClr val="222222"/></a:dk2><a:lt2><a:srgbClr val="EEEEEE"/></a:lt2>
<a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2>
<a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4>
<a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6>
<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
</a:clrScheme>
<a:fontScheme name="Style Theme">
<a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface="Aptos Display"/><a:cs typeface=""/></a:majorFont>
<a:minorFont><a:latin typeface="Aptos"/><a:ea typeface="Aptos"/><a:cs typeface=""/></a:minorFont>
</a:fontScheme>
<a:fmtScheme name="Style Theme">
<a:fillStyleLst>
<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
<a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"/></a:gs><a:gs pos="100000"><a:schemeClr val="lt1"/></a:gs></a:gsLst></a:gradFill>
<a:solidFill><a:schemeClr val="accent1"/></a:solidFill>
</a:fillStyleLst>
<a:lnStyleLst>
<a:ln w="12700" cap="rnd"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="dash"/><a:round/></a:ln>
<a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
<a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
</a:lnStyleLst>
<a:effectStyleLst>
<a:effectStyle><a:effectLst><a:outerShdw blurRad="38100" dist="25400" dir="2700000"><a:schemeClr val="phClr"/></a:outerShdw></a:effectLst></a:effectStyle>
<a:effectStyle><a:effectLst><a:glow rad="63500"><a:schemeClr val="phClr"/></a:glow></a:effectLst></a:effectStyle>
<a:effectStyle><a:effectLst><a:softEdge rad="127000"/></a:effectLst></a:effectStyle>
</a:effectStyleLst>
<a:bgFillStyleLst><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:bgFillStyleLst>
</a:fmtScheme>
</a:themeElements></a:theme>`;

async function packageWithStyledShape(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file("word/theme/theme1.xml", themeXml);
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:wps="${WPS}"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="1905000" cy="952500"/><wp:docPr id="1" name="Styled Shape"/><a:graphic><a:graphicData uri="${WPS}"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom></wps:spPr><wps:style><a:lnRef idx="1"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent2"/></a:fillRef><a:effectRef idx="1"><a:schemeClr val="accent3"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></wps:style><wps:txbx><w:txbxContent><w:p><w:r><w:t>Styled text</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("shape style references and theme effects", () => {
  it("resolves fillRef, lnRef and effectRef against the theme format styles", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithStyledShape(),
    );
    const textBox = getRunTextBox(
      getDocumentParagraphs(document)[0]!.runs[0]!,
    )!;
    expect(textBox.shape).toMatchObject({
      preset: "roundRect",
      fill: "#ED7D31",
      borderColor: "#4472C4",
      borderWidthPt: 1,
      borderCap: "round",
      borderJoin: "round",
      borderDash: "dash",
    });
    expect(textBox.shape?.effects?.outerShadow).toMatchObject({
      color: "#A5A5A5",
      blurPt: 3,
      distPt: 2,
      dirDeg: 45,
    });
    expect(textBox.shape?.styleXml).toContain("<a:fillRef");
    expect(textBox.shape?.styleXml).toContain("<a:fontRef");
    const innerParagraph = textBox.blocks[0];
    expect(innerParagraph?.type).toBe("paragraph");
    if (innerParagraph?.type === "paragraph") {
      expect(innerParagraph.runs[0]?.styles).toMatchObject({
        fontFamily: "Aptos",
        color: "#FFFFFF",
      });
    }

    const themeEffects = document.design?.themeData?.effectStyles;
    expect(themeEffects).toHaveLength(3);
    expect(themeEffects?.[0]?.outerShadow?.blurPt).toBe(3);

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<wps:style>");
    expect(xml).toContain('<a:fillRef idx="1">');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedBox = getRunTextBox(
      getDocumentParagraphs(reopened)[0]!.runs[0]!,
    )!;
    expect(reopenedBox.shape?.fill).toBe("#ED7D31");
    expect(reopenedBox.shape?.effects?.outerShadow?.color).toBe("#A5A5A5");
  });

  it("writes preset theme effect styles when document effects are selected", async () => {
    const document = {
      id: "effects",
      sections: [
        {
          id: "s1",
          pageSettings: {
            width: 816,
            height: 1056,
            orientation: "portrait" as const,
            margins: {
              top: 96,
              right: 96,
              bottom: 96,
              left: 96,
              header: 48,
              footer: 48,
              gutter: 0,
            },
          },
          blocks: [createEditorParagraph("Body")],
        },
      ],
      design: { themeId: "office" as const, effectsId: "intense" },
    };
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const xml = (await zip.file("word/theme/theme1.xml")?.async("string")) ?? "";
    expect(xml).toContain("<a:effectStyleLst>");
    expect(xml).toContain("<a:outerShdw");
    expect(xml).toContain("<a:glow");
  });
});
