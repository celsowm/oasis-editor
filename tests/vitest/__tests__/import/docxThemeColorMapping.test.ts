import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { getDocumentParagraphs } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

async function build(settings: string, colorTheme: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:rPr><w:color w:themeColor="text1"/></w:rPr><w:t>Mapped</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/theme/theme1.xml",
    `<a:theme xmlns:a="${A}"><a:themeElements><a:clrScheme name="Test"><a:dk1><a:srgbClr val="111111"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="${colorTheme}"/></a:accent1></a:clrScheme></a:themeElements></a:theme>`,
  );
  zip.file("word/settings.xml", `<w:settings xmlns:w="${W}">${settings}</w:settings>`);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("theme color scheme mapping", () => {
  it("honors w:clrSchemeMapping overrides for text and background tokens", async () => {
    const mapped = await importDocxToEditorDocument(
      await build(
        '<w:clrSchemeMapping w:t1="accent1" w:bg1="accent1"/>',
        "FF0000",
      ),
    );
    expect(getDocumentParagraphs(mapped)[0]!.runs[0]!.styles?.color).toBe(
      "#FF0000",
    );

    const fallback = await importDocxToEditorDocument(
      await build("", "FF0000"),
    );
    expect(getDocumentParagraphs(fallback)[0]!.runs[0]!.styles?.color).toBe(
      "#111111",
    );
  });
});

describe("theme shading fills", () => {
  it("prefers themeFill over the literal fill fallback", async () => {
    const { parseShdFill } = await import("@/import/docx/styleUtils.js");
    const { DOMParser } = await import("@xmldom/xmldom");
    const { resolveThemeColor } = await import("@/import/docx/themeColors.js");
    const xml = `<w:shd xmlns:w="${W}" w:val="clear" w:fill="FFFFFF" w:themeFill="accent1" w:themeFillTint="80"/>`;
    const element = new DOMParser().parseFromString(xml, "application/xml")
      .documentElement as unknown as Parameters<typeof parseShdFill>[0];
    const colors = { dk1: "#111111", lt1: "#FFFFFF", accent1: "#FF0000" };
    expect(resolveThemeColor(element, colors)).toBe("#FF7F7F");
    expect(parseShdFill(element, colors)).toBe("#FF7F7F");
    expect(parseShdFill(element)).toBe("#FFFFFF");
  });
});
