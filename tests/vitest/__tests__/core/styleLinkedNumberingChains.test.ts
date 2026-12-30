import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  buildListLabels,
  getDocumentParagraphs,
  resolveParagraphList,
} from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

async function buildDocx(options: {
  numbering: string;
  styles: string;
  paragraphs: string;
}) {
  const zip = new JSZip();
  zip.file(
    "word/styles.xml",
    `<w:styles ${W}>
      <w:docDefaults><w:rPrDefault><w:rPr/></w:rPrDefault><w:pPrDefault><w:pPr/></w:pPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/></w:style>
      ${options.styles}
    </w:styles>`,
  );
  zip.file(
    "word/numbering.xml",
    `<w:numbering ${W}>${options.numbering}</w:numbering>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document ${W}><w:body>${options.paragraphs}<w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function paragraph(options: {
  styleId?: string;
  numId?: number;
  ilvl?: number;
  text: string;
}): string {
  const style = options.styleId
    ? `<w:pStyle w:val="${options.styleId}"/>`
    : "";
  const numPr =
    options.numId !== undefined || options.ilvl !== undefined
      ? `<w:numPr>${options.ilvl !== undefined ? `<w:ilvl w:val="${options.ilvl}"/>` : ""}${options.numId !== undefined ? `<w:numId w:val="${options.numId}"/>` : ""}</w:numPr>`
      : "";
  const pPr = style || numPr ? `<w:pPr>${style}${numPr}</w:pPr>` : "";
  return `<w:p>${pPr}<w:r><w:t>${options.text}</w:t></w:r></w:p>`;
}

function labels(document: Awaited<ReturnType<typeof importDocxToEditorDocument>>) {
  const map = buildListLabels(document, "en-US");
  return getDocumentParagraphs(document).map(
    (item) => map.get(item.id) ?? "",
  );
}

describe("style-linked numbering chains", () => {
  it("follows numStyleLink to a style whose list comes from styleLink", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx({
        numbering: `
          <w:abstractNum w:abstractNumId="0">
            <w:numStyleLink w:val="LinkedNumbering"/>
          </w:abstractNum>
          <w:abstractNum w:abstractNumId="1">
            <w:styleLink w:val="LinkedNumbering"/>
            <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1)"/><w:lvlJc w:val="left"/></w:lvl>
          </w:abstractNum>
          <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
          <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
        styles: `<w:style w:type="paragraph" w:styleId="LinkedNumbering"><w:name w:val="Linked Numbering"/></w:style>`,
        paragraphs:
          paragraph({ styleId: "LinkedNumbering", text: "A" }) +
          paragraph({ numId: 1, text: "B" }),
      }),
    );
    const [first, second] = getDocumentParagraphs(document);
    expect(resolveParagraphList(first!, document.styles)).toBeDefined();
    // Both paths resolve to the same abstract definition and share its counter.
    expect(labels(document)).toEqual(["i)", "ii)"]);
  });

  it("follows numStyleLink to a style named by a level's pStyle", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx({
        numbering: `
          <w:abstractNum w:abstractNumId="0">
            <w:numStyleLink w:val="LevelList"/>
          </w:abstractNum>
          <w:abstractNum w:abstractNumId="1">
            <w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="upperLetter"/><w:pStyle w:val="LevelList"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl>
          </w:abstractNum>
          <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
          <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
        styles: `<w:style w:type="paragraph" w:styleId="LevelList"><w:name w:val="Level List"/></w:style>`,
        paragraphs:
          paragraph({ styleId: "LevelList", text: "A" }) +
          paragraph({ numId: 1, text: "B" }),
      }),
    );
    expect(labels(document)).toEqual(["C.", "D."]);
  });

  it("collapses chained numStyleLink definitions and inherits lists via basedOn", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx({
        numbering: `
          <w:abstractNum w:abstractNumId="0">
            <w:numStyleLink w:val="StyleB"/>
          </w:abstractNum>
          <w:abstractNum w:abstractNumId="1">
            <w:styleLink w:val="StyleB"/>
            <w:numStyleLink w:val="StyleC"/>
          </w:abstractNum>
          <w:abstractNum w:abstractNumId="2">
            <w:styleLink w:val="StyleC"/>
            <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl>
          </w:abstractNum>
          <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
          <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
          <w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>`,
        styles: `
          <w:style w:type="paragraph" w:styleId="StyleB"><w:name w:val="Style B"/></w:style>
          <w:style w:type="paragraph" w:styleId="StyleC"><w:name w:val="Style C"/></w:style>
          <w:style w:type="paragraph" w:styleId="DerivedC"><w:name w:val="Derived C"/><w:basedOn w:val="StyleC"/></w:style>`,
        paragraphs:
          paragraph({ styleId: "DerivedC", text: "A" }) +
          paragraph({ numId: 1, text: "B" }) +
          paragraph({ numId: 2, text: "C" }),
      }),
    );
    expect(labels(document)).toEqual(["i.", "ii.", "iii."]);
  });

  it("resolves a level-only override against a style's implicitly linked list", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx({
        numbering: `
          <w:abstractNum w:abstractNumId="1">
            <w:styleLink w:val="BaseLinked"/>
            <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl>
            <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/><w:lvlJc w:val="left"/></w:lvl>
          </w:abstractNum>
          <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
        styles: `
          <w:style w:type="paragraph" w:styleId="BaseLinked"><w:name w:val="Base Linked"/></w:style>
          <w:style w:type="paragraph" w:styleId="DerivedLinked"><w:name w:val="Derived Linked"/><w:basedOn w:val="BaseLinked"/></w:style>`,
        paragraphs:
          paragraph({ styleId: "BaseLinked", text: "A" }) +
          paragraph({ styleId: "DerivedLinked", ilvl: 1, text: "B" }) +
          paragraph({ styleId: "DerivedLinked", text: "C" }),
      }),
    );
    const second = getDocumentParagraphs(document)[1]!;
    expect(resolveParagraphList(second, document.styles)).toMatchObject({
      instanceId: "2",
      level: 1,
    });
    expect(labels(document)).toEqual(["i.", "a)", "ii."]);
  });

  it("applies start overrides on a num that borrows a linked abstract", async () => {
    const document = await importDocxToEditorDocument(
      await buildDocx({
        numbering: `
          <w:abstractNum w:abstractNumId="0">
            <w:numStyleLink w:val="OverrideStyle"/>
          </w:abstractNum>
          <w:abstractNum w:abstractNumId="1">
            <w:styleLink w:val="OverrideStyle"/>
            <w:lvl w:ilvl="0"><w:start w:val="5"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/></w:lvl>
          </w:abstractNum>
          <w:num w:numId="1"><w:abstractNumId w:val="0"/>
            <w:lvlOverride w:ilvl="0"><w:startOverride w:val="2"/></w:lvlOverride>
          </w:num>
          <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`,
        styles: `<w:style w:type="paragraph" w:styleId="OverrideStyle"><w:name w:val="Override Style"/></w:style>`,
        paragraphs:
          paragraph({ numId: 1, text: "A" }) +
          paragraph({ numId: 1, text: "B" }),
      }),
    );
    expect(labels(document)).toEqual(["ii.", "iii."]);
  });
});
