import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { getDocumentParagraphs } from "./docxTestHelpers.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import { createEditorDocument, createEditorParagraphFromRuns } from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

async function buildDocx(parts: Record<string, string>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [path, xml] of Object.entries(parts)) zip.file(path, xml);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX paragraph and run shading patterns", () => {
  it("imports, renders and round-trips pattern fills and foregrounds", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:shd w:val="pct25" w:color="FF0000" w:fill="00FF00"/></w:pPr><w:r><w:rPr><w:shd w:val="horzStripe" w:color="0000FF" w:fill="FFFF00"/></w:rPr><w:t>Patterned</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const paragraph = getDocumentParagraphs(document)[0]!;
    expect(paragraph.style?.shading).toBe("#00FF00");
    expect(paragraph.style?.shadingPattern).toEqual({
      pattern: "pct25",
      foreground: "#FF0000",
    });
    expect(paragraph.runs[0]!.styles?.shading).toBe("#FFFF00");
    expect(paragraph.runs[0]!.styles?.shadingPattern).toEqual({
      pattern: "horzStripe",
      foreground: "#0000FF",
    });
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain(
      '<w:shd w:val="pct25" w:color="FF0000" w:fill="00FF00"/>',
    );
    expect(xml).toContain(
      '<w:shd w:val="horzStripe" w:color="0000FF" w:fill="FFFF00"/>',
    );
    const reopened = await importDocxToEditorDocument(exported);
    expect(
      getDocumentParagraphs(reopened)[0]!.style?.shadingPattern,
    ).toEqual({ pattern: "pct25", foreground: "#FF0000" });
  });

  it("resolves theme foreground color transforms on pattern fills", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:shd w:val="pct50" w:themeColor="accent1" w:themeTint="80" w:fill="FFFFFF"/></w:pPr><w:r><w:t>Theme pattern</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/theme/theme1.xml": `<a:theme xmlns:a="${A}" name="Test"><a:themeElements><a:clrScheme name="Test"><a:accent1><a:srgbClr val="000000"/></a:accent1></a:clrScheme></a:themeElements></a:theme>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const pattern = getDocumentParagraphs(document)[0]!.style?.shadingPattern;
    expect(pattern?.pattern).toBe("pct50");
    expect(pattern?.foreground).toBe("#7F7F7F");
  });

  it("builds shared pattern geometry for dots, stripes, crosshatch and solid", () => {
    expect(
      buildShadingPatternPrimitives({ pattern: "solid", foreground: "#112233" }, 40, 20)
        ?.solidFill,
    ).toBe("#112233");
    expect(
      buildShadingPatternPrimitives({ pattern: "pct25", foreground: "#000" }, 40, 20)!
        .dots.length,
    ).toBeGreaterThan(0);
    expect(
      buildShadingPatternPrimitives({ pattern: "horzStripe", foreground: "#000" }, 40, 20)!
        .lines.length,
    ).toBeGreaterThan(0);
    const cross = buildShadingPatternPrimitives(
      { pattern: "diagCross", foreground: "#000" },
      40,
      20,
    )!;
    expect(cross.lines.some((line) => line.y2 > line.y1)).toBe(true);
    expect(cross.lines.some((line) => line.y2 < line.y1)).toBe(true);
  });
});

describe("run and character-style grid snapping", () => {
  function heightFor(style: Record<string, unknown>, runStyles?: Record<string, unknown>) {
    const paragraph = createEditorParagraphFromRuns([
      { text: "grid line", ...(runStyles ? { styles: runStyles } : {}) },
    ]);
    paragraph.style = {
      spacingBefore: 0,
      spacingAfter: 0,
      lineGridPitch: 40,
      lineGridType: "lines",
      ...style,
    } as never;
    const document = createEditorDocument([paragraph]);
    return projectDocumentLayout(document).pages[0]!.blocks[0]!.layout!.lines.reduce(
      (sum, line) => sum + line.height,
      0,
    );
  }

  it("leaves lines unsnapped when every run disables run-level snapToGrid", () => {
    const unsnapped = heightFor({}, { snapToGrid: false });
    expect(unsnapped % 40).not.toBe(0);
    const snapped = heightFor({});
    expect(snapped % 40).toBe(0);
    expect(snapped).not.toBe(unsnapped);
  });

  it("honors character-style snapToGrid through the style cascade", () => {
    const paragraph = createEditorParagraphFromRuns([
      { text: "grid line", styles: { styleId: "NoGrid" } },
    ]);
    paragraph.style = {
      spacingBefore: 0,
      spacingAfter: 0,
      lineGridPitch: 40,
      lineGridType: "lines",
    };
    const document = createEditorDocument([paragraph]);
    document.styles = {
      NoGrid: {
        id: "NoGrid",
        name: "No Grid",
        type: "character",
        textStyle: { snapToGrid: false },
      },
    };
    const height = projectDocumentLayout(document).pages[0]!.blocks[0]!.layout!.lines.reduce(
      (sum, line) => sum + line.height,
      0,
    );
    expect(height % 40).not.toBe(0);
  });
});
