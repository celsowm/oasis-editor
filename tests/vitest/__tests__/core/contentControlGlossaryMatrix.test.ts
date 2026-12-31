import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { createEditorStateFromDocument, createEditorParagraph } from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphText,
  paragraphOffsetToPosition,
  type EditorParagraphNode,
} from "@/core/model.js";
import { setContentControlValue } from "@/core/document/contentControlTransactions.js";
import {
  pictureContentControlAtSelection,
  replacePictureContentControl,
} from "@/core/document/pictureContentControl.js";
import {
  deleteBuildingBlock,
  insertBuildingBlock,
  listBuildingBlocks,
  saveBuildingBlock,
} from "@/core/commands/buildingBlocks.js";
import { insertContentControl } from "@/core/commands/contentControlInsertion.js";
import { createEditorDocument } from "@/core/editorState.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";

async function buildDocx(parts: Record<string, string>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [path, xml] of Object.entries(parts)) zip.file(path, xml);
  return zip.generateAsync({ type: "arraybuffer" });
}

async function part(buffer: ArrayBuffer, path: string): Promise<string | undefined> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.file(path)?.async("string");
}

function drawingXml(rId: string): string {
  return `<w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="1" name="Picture"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="95250" cy="95250"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
}

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4//8/AwAI/AL+Xh6qAAAAAElFTkSuQmCC";

function paragraphText(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run) => run.text).join("");
}

describe("content control and glossary matrix", () => {
  it("formats and round-trips locale/calendar-aware date controls", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:sdt><w:sdtPr><w:tag w:val="date"/><w:date w:fullDate="2025-07-08T14:30:00Z"><w:dateFormat w:val="gggg yyyy/MM/dd"/><w:lid w:val="ja-JP"/><w:calendar w:val="japan"/><w:storeMappedDataAs w:val="date"/></w:date></w:sdtPr><w:sdtContent><w:p><w:r><w:t>2025/07/08</w:t></w:r></w:p></w:sdtContent></w:sdt><w:sectPr/></w:body></w:document>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const paragraph = getDocumentParagraphs(document)[0]!;
    const groupId = paragraph.sdtWrappers![0]!.groupId;
    expect(paragraph.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      kind: "date",
      lid: "ja-JP",
      calendar: "japan",
      dateFormat: "gggg yyyy/MM/dd",
      storeMappedDataAs: "date",
    });
    const state = createEditorStateFromDocument(document);
    const updated = setContentControlValue(state, groupId, "2025-07-08");
    const nextParagraph = getDocumentParagraphs(updated.document)[0]!;
    expect(getParagraphText(nextParagraph)).toBe("令和 0007/07/08");
    expect(nextParagraph.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
      fullDate: "2025-07-08T00:00:00Z",
    });
    const exported = await exportEditorDocumentToDocx(updated.document);
    const xml = (await part(exported, "word/document.xml")) ?? "";
    expect(xml).toContain('w:lid w:val="ja-JP"');
    expect(xml).toContain('w:calendar w:val="japan"');
    expect(xml).toContain('w:dateFormat w:val="gggg yyyy/MM/dd"');
    const reopened = await importDocxToEditorDocument(exported);
    expect(
      getDocumentParagraphs(reopened)[0]!.sdtWrappers![0]!.sdtPr.subtype,
    ).toMatchObject({ kind: "date", calendar: "japan", lid: "ja-JP" });
  });

  it("replaces the image in a picture content control at the selection", async () => {
    const build = async (lock = "") =>
      buildDocx({
        "word/document.xml": `<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><w:body><w:p><w:sdt><w:sdtPr>${lock}<w:tag w:val="pic"/><w:picture/></w:sdtPr><w:sdtContent><w:r>${drawingXml("rIdImg")}</w:r></w:sdtContent></w:sdt></w:p><w:sectPr/></w:body></w:document>`,
        "word/_rels/document.xml.rels": `<Relationships xmlns="${PKG}"><Relationship Id="rIdImg" Type="${R}/image" Target="media/photo.png"/></Relationships>`,
        "word/media/photo.png": PNG_BASE64,
      });
    const document = await importDocxToEditorDocument(await build());
    const paragraph = getDocumentParagraphs(document)[0]!;
    const imageRun = paragraph.runs.find((run) => run.kind === "image")!;
    expect(imageRun.sdtWrappers![0]!.sdtPr.subtype).toEqual({ kind: "picture" });
    const groupId = imageRun.sdtWrappers![0]!.groupId;
    let state = createEditorStateFromDocument(document);
    state = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 0),
      },
    };
    expect(pictureContentControlAtSelection(state)).toBe(groupId);
    const newSrc = `data:image/png;base64,${PNG_BASE64}`;
    const updated = replacePictureContentControl(state, {
      src: newSrc,
      width: 120,
      height: 80,
      alt: "Replacement",
    });
    expect(updated).not.toBe(state);
    const nextParagraph = getDocumentParagraphs(updated.document)[0]!;
    const nextImage = nextParagraph.runs.find((run) => run.kind === "image")!;
    expect(nextImage.kind).toBe("image");
    if (nextImage.kind === "image") {
      expect(nextImage.image).toMatchObject({
        src: newSrc,
        width: 120,
        height: 80,
        alt: "Replacement",
      });
      expect(nextImage.sdtWrappers![0]!.groupId).toBe(groupId);
    }
    const exported = await exportEditorDocumentToDocx(updated.document);
    const xml = (await part(exported, "word/document.xml")) ?? "";
    expect(xml).toContain("<w:picture/>");

    const lockedDocument = await importDocxToEditorDocument(
      await build('<w:lock w:val="contentLocked"/>'),
    );
    const lockedParagraph = getDocumentParagraphs(lockedDocument)[0]!;
    let lockedState = createEditorStateFromDocument(lockedDocument);
    lockedState = {
      ...lockedState,
      selection: {
        anchor: paragraphOffsetToPosition(lockedParagraph, 0),
        focus: paragraphOffsetToPosition(lockedParagraph, 0),
      },
    };
    expect(
      replacePictureContentControl(lockedState, { src: newSrc, width: 10, height: 10 }),
    ).toBe(lockedState);
  });

  it("parses and round-trips building-block controls and authors gallery controls", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:sdt><w:sdtPr><w:tag w:val="toc"/><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartCategory w:val="Built-In"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Contents</w:t></w:r></w:p></w:sdtContent></w:sdt><w:sdt><w:sdtPr><w:docPartList><w:docPartGallery w:val="docParts"/><w:docPartCategory w:val="General"/></w:docPartList></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Quick Parts</w:t></w:r></w:p></w:sdtContent></w:sdt><w:sectPr/></w:body></w:document>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const paragraphs = getDocumentParagraphs(document);
    expect(paragraphs[0]!.sdtWrappers![0]!.sdtPr.subtype).toEqual({
      kind: "buildingBlock",
      gallery: "Table of Contents",
      category: "Built-In",
      unique: true,
    });
    expect(paragraphs[1]!.sdtWrappers![0]!.sdtPr.subtype).toEqual({
      kind: "buildingBlock",
      list: true,
      gallery: "docParts",
      category: "General",
    });
    const exported = await exportEditorDocumentToDocx(document);
    const xml = (await part(exported, "word/document.xml")) ?? "";
    expect(xml).toContain("<w:docPartObj>");
    expect(xml).toContain('<w:docPartGallery w:val="Table of Contents"/>');
    expect(xml).toContain("<w:docPartUnique/>");
    expect(xml).toContain("<w:docPartList>");
    const reopened = await importDocxToEditorDocument(exported);
    expect(
      getDocumentParagraphs(reopened)[1]!.sdtWrappers![0]!.sdtPr.subtype,
    ).toMatchObject({ kind: "buildingBlock", list: true, gallery: "docParts" });

    const baseState = createEditorStateFromDocument(createEditorDocument([createEditorParagraph("")]));
    const withControl = insertContentControl(baseState, {
      kind: "buildingBlock",
      gallery: "autoTxt",
      category: "Sales",
    });
    const authored = getDocumentParagraphs(withControl.document)[0]!;
    expect(authored.runs[0]!.sdtWrappers![0]!.sdtPr.subtype).toEqual({
      kind: "buildingBlock",
      gallery: "autoTxt",
      category: "Sales",
    });
  });

  it("imports, exports and source-preserves glossary documents", async () => {
    const glossary = `<w:glossaryDocument xmlns:w="${W}" xmlns:r="${R}"><w:docParts><w:docPart><w:docPartPr><w:name w:val="Signature"/><w:style w:val="Normal"/><w:category><w:name w:val="General"/><w:gallery w:val="docParts"/></w:category><w:types><w:type w:val="normal"/></w:types><w:behaviors><w:behavior w:val="content"/></w:behaviors><w:description w:val="A closing line"/><w:guid w:val="{0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0}"/><w15:customPr xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" w15:val="keep"/></w:docPartPr><w:docPartBody><w:p><w:r><w:t>Kind regards, Ann</w:t></w:r></w:p></w:docPartBody></w:docPart><w:docPart><w:docPartPr><w:name w:val="Price table"/><w:category><w:name w:val="Sales"/><w:gallery w:val="autoTxt"/></w:category><w:types><w:type w:val="bbPlcHdr"/><w:type w:val="madeUp"/></w:types><w:behaviors><w:behavior w:val="p"/><w:behavior w:val="pg"/></w:behaviors><w:guid w:val="{11111111-2222-3333-4444-555555555555}"/></w:docPartPr><w:docPartBody><w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Price</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Prices exclude tax.</w:t></w:r></w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>`;
    const buffer = await buildDocx({
      "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/glossary/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.glossary+xml"/></Types>`,
      "_rels/.rels": `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/_rels/document.xml.rels": `<Relationships xmlns="${PKG}"><Relationship Id="rIdGlossary" Type="${R}/glossaryDocument" Target="glossary/document.xml"/></Relationships>`,
      "word/glossary/document.xml": glossary,
    });
    const document = await importDocxToEditorDocument(buffer);
    expect(document.glossary).toHaveLength(2);
    expect(document.glossary![0]).toMatchObject({
      name: "Signature",
      gallery: "docParts",
      category: "General",
      description: "A closing line",
      guid: "{0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0}",
      style: "Normal",
      types: ["normal"],
      behaviors: ["content"],
    });
    expect(document.glossary![0]!.unknownPrXml).toContain("customPr");
    expect(document.glossary![1]).toMatchObject({
      name: "Price table",
      gallery: "autoTxt",
      category: "Sales",
      types: ["bbPlcHdr"],
      behaviors: ["p", "pg"],
    });
    expect(document.glossary![1]!.blocks.some((block) => block.type === "table")).toBe(true);

    const exported = await exportEditorDocumentToDocx(document);
    const glossaryXml = (await part(exported, "word/glossary/document.xml")) ?? "";
    expect(glossaryXml).toContain("<w:glossaryDocument");
    expect(glossaryXml).toContain('w:val="Signature"');
    expect(glossaryXml).toContain('w:val="autoTxt"');
    expect(glossaryXml).toMatch(/<w:tbl\b/);
    expect(glossaryXml).toContain("customPr");
    const rels = (await part(exported, "word/_rels/document.xml.rels")) ?? "";
    expect(rels).toContain("/glossaryDocument");
    const contentTypes = (await part(exported, "[Content_Types].xml")) ?? "";
    expect(contentTypes).toContain("/word/glossary/document.xml");
    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.glossary!.map((entry) => entry.name)).toEqual([
      "Signature",
      "Price table",
    ]);

    // Source-backed export keeps an unchanged glossary byte-for-byte, and
    // replaces it from the model after an edit.
    const sourced = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const preserved = await exportEditorDocumentToDocxPreservingSource(sourced);
    expect(await part(preserved, "word/glossary/document.xml")).toBe(glossary);
    const edited = {
      ...sourced,
      glossary: sourced.glossary!.map((entry, index) =>
        index === 0 ? { ...entry, name: "Sign-off" } : entry,
      ),
    };
    const updated = await exportEditorDocumentToDocxPreservingSource(edited);
    const updatedGlossary = (await part(updated, "word/glossary/document.xml")) ?? "";
    expect(updatedGlossary).toContain('w:val="Sign-off"');
    expect(updatedGlossary).not.toContain('w:val="Signature"');
  });

  it("authors, lists, inserts and deletes document building blocks", () => {
    const paragraph = createEditorParagraph("Kind regards, Ann");
    const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, paragraphText(paragraph).length),
      },
    };
    const saved = saveBuildingBlock(selected, {
      name: "Signature",
      gallery: "docParts",
      category: "General",
      description: "Closing",
    });
    expect(saved.document.glossary).toHaveLength(1);
    expect(saved.document.glossary![0]).toMatchObject({
      name: "Signature",
      gallery: "docParts",
      category: "General",
      description: "Closing",
      types: ["normal"],
      behaviors: ["content"],
    });
    expect(saved.document.glossary![0]!.guid).toMatch(/^\{[0-9A-F-]+\}$/);
    expect(listBuildingBlocks(saved.document, "docParts")).toHaveLength(1);
    expect(listBuildingBlocks(saved.document, "autoTxt")).toHaveLength(0);

    const inserted = insertBuildingBlock(saved, "Signature");
    expect(inserted).not.toBe(saved);
    expect(
      getDocumentParagraphs(inserted.document).some((candidate) =>
        getParagraphText(candidate).includes("Kind regards, Ann"),
      ),
    ).toBe(true);
    const insertedTwice = insertBuildingBlock(inserted, "Signature");
    const paragraphs = getDocumentParagraphs(insertedTwice.document);
    expect(paragraphs.map((p) => getParagraphText(p)).join("|")).toContain(
      "Kind regards, Ann",
    );
    expect(new Set(paragraphs.map((p) => p.id)).size).toBe(paragraphs.length);

    const deleted = deleteBuildingBlock(saved, "Signature");
    expect(deleted.document.glossary).toEqual([]);
    expect(
      saveBuildingBlock(selected, { name: "   " }),
    ).toBe(selected);
  });
});
