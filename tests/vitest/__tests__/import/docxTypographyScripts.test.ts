import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  getDocumentParagraphs,
  resolveTextStyleForChar,
  symbolChar,
  mapSymbolText,
} from "@/core/model.js";
import { measureCharacterWidth } from "@/ui/textMeasurement/characterWidth.js";
import { resolveRenderedTextChar } from "@/core/smallCaps.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { setShowHiddenText } from "@/core/commands/hiddenText.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { exportEditorDocumentToHtml } from "@/export/html/exportEditorDocumentToHtml.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

async function buildDocx(
  body: string,
  styles?: string,
  theme?: string,
  settings?: string,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  if (styles) zip.file("word/styles.xml", styles);
  if (theme) zip.file("word/theme/theme1.xml", theme);
  if (settings) zip.file("word/settings.xml", settings);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX script-specific typography", () => {
  it("imports and exports per-script fonts, sizes and bold/italic overrides", async () => {
    const docx = await buildDocx(`
      <w:p><w:r><w:rPr>
        <w:rFonts w:ascii="Arial" w:hAnsi="Times New Roman" w:eastAsia="MS Mincho" w:cs="Tahoma"/>
        <w:b/><w:bCs w:val="0"/>
        <w:i/><w:iCs/>
        <w:sz w:val="24"/><w:szCs w:val="36"/>
      </w:rPr><w:t>Latin العربية 漢字</w:t></w:r></w:p>`);
    const document = await importDocxToEditorDocument(docx);
    const run = getDocumentParagraphs(document)[0]!.runs[0]!;
    expect(run.styles).toMatchObject({
      fontFamily: "Arial, sans-serif",
      fontFamilyHAnsi: '"Times New Roman", serif',
      fontFamilyEastAsia: '"MS Mincho", sans-serif',
      fontFamilyCs: "Tahoma, sans-serif",
      bold: true,
      boldCs: false,
      italic: true,
    });
    expect(run.styles?.fontSize).toBeCloseTo(16, 3);
    expect(run.styles?.fontSizeCs).toBeCloseTo(24, 3);

    const arabic = resolveTextStyleForChar(run.styles, "ع")!;
    expect(arabic).toMatchObject({
      fontFamily: "Tahoma, sans-serif",
      fontSize: 24,
      bold: false,
      italic: true,
    });
    const han = resolveTextStyleForChar(run.styles, "漢")!;
    expect(han.fontFamily).toBe('"MS Mincho", sans-serif');
    const latin = resolveTextStyleForChar(run.styles, "A")!;
    expect(latin.fontFamily).toBe("Arial, sans-serif");
    expect(latin.bold).toBe(true);

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toContain(
      'w:ascii="Arial" w:hAnsi="Times New Roman" w:eastAsia="MS Mincho" w:cs="Tahoma"',
    );
    expect(xml).toContain('<w:b/><w:bCs w:val="0"/>');
    expect(xml).toContain('<w:i/><w:iCs/>');
    expect(xml).toContain('<w:sz w:val="24"/><w:szCs w:val="36"/>');
  });

  it("resolves theme font slots per script and uses complex-script metrics", async () => {
    const theme = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="${A}" name="Slots"><a:themeElements>
  <a:fontScheme name="Slots">
    <a:majorFont><a:latin typeface="Cambria"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Aldhabi"/></a:majorFont>
    <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Meiryo"/><a:cs typeface="Tahoma"/></a:minorFont>
  </a:fontScheme>
</a:themeElements></a:theme>`;
    const docx = await buildDocx(
      `<w:p><w:r><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="majorEastAsia" w:cstheme="majorBidi"/><w:sz w:val="20"/><w:szCs w:val="40"/></w:rPr><w:t>A 漢 ع</w:t></w:r></w:p>`,
      undefined,
      theme,
    );
    const document = await importDocxToEditorDocument(docx);
    const run = getDocumentParagraphs(document)[0]!.runs[0]!;
    expect(run.styles?.fontFamily).toBe("Calibri, sans-serif");
    expect(run.styles?.fontFamilyEastAsia).toBe('"Yu Gothic", sans-serif');
    expect(run.styles?.fontFamilyCs).toBe("Aldhabi, sans-serif");
    const widthBase = measureCharacterWidth("ع", run.styles, 16);
    const widthCs = measureCharacterWidth(
      "ع",
      { ...run.styles, fontSizeCs: 32 },
      16,
    );
    expect(widthCs).toBeGreaterThan(widthBase);
  });
  it("matches themeFontLang to supplemental a:font script fallbacks", async () => {
    const theme = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="${A}" name="Scripts"><a:themeElements>
  <a:fontScheme name="Scripts">
    <a:majorFont><a:latin typeface="Cambria"/><a:ea typeface=""/><a:cs typeface=""/>
      <a:font script="Jpan" typeface="MS Gothic"/><a:font script="Hans" typeface="SimSun"/><a:font script="Arab" typeface="Dubai"/></a:majorFont>
    <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>
      <a:font script="Jpan" typeface="Yu Gothic"/><a:font script="Arab" typeface="Tahoma"/></a:minorFont>
  </a:fontScheme>
</a:themeElements></a:theme>`;
    const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${W}"><w:themeFontLang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/></w:settings>`;
    const docx = await buildDocx(
      `<w:p><w:r><w:rPr><w:rFonts w:eastAsiaTheme="majorEastAsia" w:cstheme="majorBidi"/></w:rPr><w:t>漢 ع</w:t></w:r></w:p>`,
      undefined,
      theme,
      settings,
    );
    const document = await importDocxToEditorDocument(docx);
    const run = getDocumentParagraphs(document)[0]!.runs[0]!;
    expect(resolveTextStyleForChar(run.styles, "漢")?.fontFamily).toBe(
      '"MS Gothic", sans-serif',
    );
    expect(resolveTextStyleForChar(run.styles, "ع")?.fontFamily).toBe(
      "Dubai, sans-serif",
    );

    const chineseSettings = settings.replace("ja-JP", "zh-CN");
    const chinese = await importDocxToEditorDocument(
      await buildDocx(
        `<w:p><w:r><w:rPr><w:rFonts w:eastAsiaTheme="majorEastAsia"/></w:rPr><w:t>漢</w:t></w:r></w:p>`,
        undefined,
        theme,
        chineseSettings,
      ),
    );
    expect(
      resolveTextStyleForChar(
        getDocumentParagraphs(chinese)[0]!.runs[0]!.styles,
        "漢",
      )?.fontFamily,
    ).toBe("SimSun, sans-serif");
  });
});

describe("symbol font mapping and hidden text modes", () => {
  it("maps Symbol/Wingdings PUA and bare codes to Unicode while retaining sym metadata", async () => {
    expect(symbolChar("Symbol", "\uF0B7")).toBe("•");
    expect(symbolChar("Wingdings", "\uF0A7")).toBe("▪");
    expect(symbolChar("Wingdings", "§")).toBe("▪");
    expect(symbolChar("Webdings", "\uF059")).toBe("\u{1F394}");
    expect(mapSymbolText("Wingdings", "J\uF04C")).toBe("☺☹");
    expect(
      resolveRenderedTextChar("\uF0A7", { fontFamily: "Wingdings" }),
    ).toBe("▪");

    const docx = await buildDocx(
      `<w:p><w:r><w:sym w:font="Wingdings" w:char="F0A7"/></w:r></w:p>`,
    );
    const document = await importDocxToEditorDocument(docx);
    const run = getDocumentParagraphs(document)[0]!.runs[0]!;
    expect(run.kind).toBe("sym");
    expect(run.text).toBe("\uF0A7");
    expect(resolveRenderedTextChar(run.text, run.styles)).toBe("▪");
  });

  it("distinguishes vanish, webHidden and specVanish across canvas, PDF and HTML", async () => {
    const docx = await buildDocx(`
      <w:p><w:r><w:t>Visible </w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>Vanished </w:t></w:r><w:r><w:rPr><w:webHidden/></w:rPr><w:t>WebOnly </w:t></w:r><w:r><w:rPr><w:specVanish/></w:rPr><w:t>Special</w:t></w:r></w:p>`);
    const document = await importDocxToEditorDocument(docx);
    const state = createEditorStateFromDocument(document);
    expect(state.showHiddenText).toBeUndefined();
    expect(setShowHiddenText(state, true).showHiddenText).toBe(true);

    const html = exportEditorDocumentToHtml(document);
    expect(html).toContain("display:none");
    expect(html).toContain("Visible");
    expect(html).toContain("WebOnly");

    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    await (await exportEditorDocumentToPdfBlob(document)).arrayBuffer();
    const drawn = drawText.mock.calls
      .map((call) => String(call[1].text))
      .join("");
    expect(drawn).toContain("Visible");
    expect(drawn).toContain("WebOnly");
    expect(drawn).not.toContain("Vanished");
    expect(drawn).not.toContain("Special");
    drawText.mockRestore();
  });
});
