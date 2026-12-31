import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { resolveImageSrc } from "@/core/model.js";
import { setDocumentPageBackgroundPicture } from "@/core/commands/design.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const V = "urn:schemas-microsoft-com:vml";
const O = "urn:schemas-microsoft-com:office:office";
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4//8/AwAI/AL+Xh6qAAAAAElFTkSuQmCC";

async function buildDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:v="${V}" xmlns:o="${O}"><w:background w:color="FFFFCC"><v:background id="_x0000_s1025"><v:fill r:id="rIdBg" type="tile" o:title="Paper"/></v:background></w:background><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdBg" Type="${R}/image" Target="media/paper.png"/></Relationships>`,
  );
  zip.file("word/media/paper.png", PNG_BASE64, { base64: true });
  return zip.generateAsync({ type: "arraybuffer" });
}

async function part(buffer: ArrayBuffer, path: string): Promise<string | undefined> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.file(path)?.async("string");
}

describe("DOCX page background pictures", () => {
  it("imports, renders and round-trips v:background/v:fill picture fills", async () => {
    const document = await importDocxToEditorDocument(await buildDocx());
    expect(document.design?.pageColor).toBe("#FFFFCC");
    const picture = document.design?.pageBackgroundPicture;
    expect(picture).toMatchObject({ fillMode: "tile", title: "Paper" });
    expect(resolveImageSrc(document, picture?.src)).toContain(
      "data:image/png;base64,",
    );

    const exported = await exportEditorDocumentToDocx(document);
    const xml = (await part(exported, "word/document.xml")) ?? "";
    expect(xml).toContain('<w:background w:color="FFFFCC">');
    expect(xml).toContain("<v:background");
    expect(xml).toContain('r:id="rIdOasisPageBackground"');
    expect(xml).toContain('type="tile"');
    expect(xml).toContain('o:title="Paper"');
    const rels = (await part(exported, "word/_rels/document.xml.rels")) ?? "";
    expect(rels).toContain('Id="rIdOasisPageBackground"');
    expect(rels).toContain('Target="media/page-background.png"');
    const zip = await JSZip.loadAsync(exported);
    expect(zip.file("word/media/page-background.png")).toBeDefined();

    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.design?.pageBackgroundPicture).toMatchObject({
      fillMode: "tile",
      title: "Paper",
    });
    expect(
      resolveImageSrc(reopened, reopened.design?.pageBackgroundPicture?.src),
    ).toContain("data:image/png;base64,");
  });

  it("authors a stretch page-background picture and clears it", async () => {
    const document = await importDocxToEditorDocument(await buildDocx());
    const state = createEditorStateFromDocument(document);
    const stretch = setDocumentPageBackgroundPicture(state, {
      src: `data:image/png;base64,${PNG_BASE64}`,
      fillMode: "stretch",
      title: "Full page",
    });
    expect(stretch.document.design?.pageBackgroundPicture).toEqual({
      src: `data:image/png;base64,${PNG_BASE64}`,
      fillMode: "stretch",
      title: "Full page",
    });
    const cleared = setDocumentPageBackgroundPicture(stretch, null);
    expect(cleared.document.design?.pageBackgroundPicture).toBeNull();
  });
});
