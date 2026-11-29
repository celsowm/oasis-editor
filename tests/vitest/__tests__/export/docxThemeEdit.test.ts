import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { EditorDocument } from "@/core/model.js";
import { createEditorParagraph } from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const sourceXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="${A}" name="Imported"><a:themeElements><a:clrScheme name="Imported"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2></a:clrScheme><a:fontScheme name="Imported"><a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface="Aptos Display"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/><a:ea typeface="Aptos"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Imported"><a:customEffect val="keep-me"/><a:fillStyleLst/></a:fmtScheme></a:themeElements></a:theme>`;

function documentWithTheme(
  themeData: NonNullable<NonNullable<EditorDocument["design"]>["themeData"]>,
): EditorDocument {
  return {
    id: "theme-edit",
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
    design: { themeId: "office", themeData },
  };
}

async function themePart(document: EditorDocument): Promise<string> {
  const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
  return (await zip.file("word/theme/theme1.xml")?.async("string")) ?? "";
}

describe("theme edits survive source-backed export (OX-023 slice A)", () => {
  it("overlays edited colors and fonts without dropping unknown effects", async () => {
    const xml = await themePart(
      documentWithTheme({
        sourceXml,
        colors: { accent1: "#123456" },
        fonts: { major: { majorHAnsi: "Cambria Math" } },
      }),
    );
    expect(xml).toContain('<a:accent1><a:srgbClr val="123456"/></a:accent1>');
    expect(xml).toContain('<a:latin typeface="Cambria Math"/>');
    expect(xml).toContain('<a:accent2><a:srgbClr val="ED7D31"/></a:accent2>');
    expect(xml).toContain('<a:customEffect val="keep-me"/>');
  });

  it("keeps the imported theme byte-for-byte when nothing changed", async () => {
    const xml = await themePart(documentWithTheme({ sourceXml }));
    expect(xml).toBe(sourceXml);
  });
});
