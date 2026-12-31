import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  createEditorDocument,
  createEditorFootnote,
  createEditorParagraph,
  createFootnoteReferenceRun,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  getRunFootnoteReference,
  getRunEndnoteReference,
  type EditorDocument,
  type EditorLayoutBlock,
  type EditorParagraphNode,
} from "@/core/model.js";
import {
  collectFootnoteReferences,
  renumberFootnotes,
} from "@/core/footnotes.js";
import { collectEndnoteReferences, renumberEndnotes } from "@/core/endnotes.js";
import { renumberFootnotesForDocument } from "@/core/document/noteRenumberLayout.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W15 = "http://schemas.microsoft.com/office/word/2012/wordml";

async function buildDocx(parts: Record<string, string>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [path, xml] of Object.entries(parts)) zip.file(path, xml);
  return zip.generateAsync({ type: "arraybuffer" });
}

async function xmlPart(
  buffer: ArrayBuffer,
  path: string,
): Promise<string | undefined> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.file(path)?.async("string");
}

function paragraphText(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run) => run.text).join("");
}

function blockTexts(blocks: EditorLayoutBlock[] | undefined): string[] {
  return (blocks ?? []).flatMap((block) => {
    if (block.sourceBlock.type === "paragraph") {
      return [block.layout?.text ?? paragraphText(block.sourceBlock)];
    }
    return [];
  });
}

describe("DOCX note parity", () => {
  it("imports, normalizes and round-trips custom footnote and endnote marks", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>A</w:t></w:r><w:r><w:footnoteReference w:customMarkFollows="1" w:id="2"/></w:r><w:r><w:t>*</w:t></w:r><w:r><w:t> B</w:t></w:r><w:r><w:endnoteReference w:customMarkFollows="1" w:id="2"/></w:r><w:r><w:t>†</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/footnotes.xml": `<w:footnotes xmlns:w="${W}"><w:footnote w:id="2"><w:p><w:r><w:t>*</w:t></w:r><w:r><w:t xml:space="preserve"> Custom note</w:t></w:r></w:p></w:footnote></w:footnotes>`,
      "word/endnotes.xml": `<w:endnotes xmlns:w="${W}"><w:endnote w:id="2"><w:p><w:r><w:t>†</w:t></w:r><w:r><w:t xml:space="preserve"> Custom endnote</w:t></w:r></w:p></w:endnote></w:endnotes>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const footnote = collectFootnoteReferences(document)[0]!;
    expect(footnote.run.text).toBe("*");
    expect(getRunFootnoteReference(footnote.run)).toMatchObject({
      customMark: "*",
    });
    const endnote = collectEndnoteReferences(document)[0]!;
    expect(endnote.run.text).toBe("†");
    expect(getRunEndnoteReference(endnote.run)).toMatchObject({
      customMark: "†",
    });
    const noteId = getRunFootnoteReference(footnote.run)!.footnoteId;
    expect(
      paragraphText(
        document.footnotes!.items[noteId]!.blocks[0] as EditorParagraphNode,
      ),
    ).toBe(" Custom note");
    const endnoteId = getRunEndnoteReference(endnote.run)!.endnoteId;
    expect(
      paragraphText(
        document.endnotes!.items[endnoteId]!.blocks[0] as EditorParagraphNode,
      ),
    ).toBe(" Custom endnote");

    const exported = await exportEditorDocumentToDocx(document);
    const documentXml = (await xmlPart(exported, "word/document.xml")) ?? "";
    expect(documentXml).toContain('w:customMarkFollows="1"');
    expect(documentXml).toMatch(/<w:t[^>]*>\*<\/w:t>/);
    expect(documentXml).toMatch(/<w:t[^>]*>†<\/w:t>/);
    const footnotesXml = (await xmlPart(exported, "word/footnotes.xml")) ?? "";
    expect(footnotesXml).toMatch(/<w:t[^>]*>\*<\/w:t>/);
    const endnotesXml = (await xmlPart(exported, "word/endnotes.xml")) ?? "";
    expect(endnotesXml).toMatch(/<w:t[^>]*>†<\/w:t>/);

    const reopened = await importDocxToEditorDocument(exported);
    expect(collectFootnoteReferences(reopened)[0]!.run.text).toBe("*");
    expect(collectEndnoteReferences(reopened)[0]!.run.text).toBe("†");
  });

  it("keeps custom marks out of automatic numbering and preserves both", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:footnoteReference w:customMarkFollows="1" w:id="1"/></w:r><w:r><w:t>*</w:t></w:r><w:r><w:t>A</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:t>B</w:t></w:r><w:r><w:footnoteReference w:id="3"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/footnotes.xml": `<w:footnotes xmlns:w="${W}"><w:footnote w:id="1"><w:p><w:r><w:t>*</w:t></w:r><w:r><w:t>one</w:t></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:t>two</w:t></w:r></w:p></w:footnote><w:footnote w:id="3"><w:p><w:r><w:t>three</w:t></w:r></w:p></w:footnote></w:footnotes>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    expect(collectFootnoteReferences(document).map((entry) => entry.run.text)).toEqual([
      "*",
      "1",
      "2",
    ]);
  });

  it("round-trips note separator stories and continuation notice, and lays out the notice", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Text</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/footnotes.xml": `<w:footnotes xmlns:w="${W}" xmlns:w15="${W15}"><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:t xml:space="preserve">More: </w:t></w:r><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:type="continuationNotice" w:id="1" w15:noticeAttr="keep"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t>(continued)</w:t></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> The note.</w:t></w:r></w:p></w:footnote></w:footnotes>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const separatorRun = (
      document.footnotes!.separator![0] as EditorParagraphNode
    ).runs[0]!;
    expect(separatorRun.noteSeparator).toBe("separator");
    const continuation = document.footnotes!.continuationSeparator![0] as EditorParagraphNode;
    expect(paragraphText(continuation)).toBe("More: ");
    expect(continuation.runs.some((run) => run.noteSeparator === "continuationSeparator")).toBe(true);
    expect(
      paragraphText(
        document.footnotes!.continuationNotice![0] as EditorParagraphNode,
      ),
    ).toBe("(continued)");

    const exported = await exportEditorDocumentToDocx(document);
    const footnotesXml = (await xmlPart(exported, "word/footnotes.xml")) ?? "";
    expect(footnotesXml).toContain('<w:footnote w:type="separator" w:id="-1">');
    expect(footnotesXml).toContain('<w:footnote w:type="continuationSeparator" w:id="0">');
    expect(footnotesXml).toContain('<w:footnote w:type="continuationNotice" w:id="1">');
    expect(footnotesXml).toContain("More: ");
    expect(footnotesXml).toContain("(continued)");
    expect(footnotesXml).toContain("<w:separator/>");
    expect(footnotesXml).toContain("<w:continuationSeparator/>");

    const reopened = await importDocxToEditorDocument(exported);
    expect(
      paragraphText(
        reopened.footnotes!.continuationNotice![0] as EditorParagraphNode,
      ),
    ).toBe("(continued)");
  });

  it("renders custom separator and continuation notice in footnote layout", () => {
    const body = createEditorParagraph("Body");
    const note = createEditorFootnote([
      createEditorParagraph(Array.from({ length: 500 }, (_, i) => `word${i}`).join(" ")),
    ]);
    body.runs = [createEditorParagraph("Body").runs[0]!, createFootnoteReferenceRun(note.id, "1")];
    const document = createEditorDocument([body]);
    document.footnotes = {
      items: { [note.id]: note },
      separator: [
        {
          id: "sep-p",
          type: "paragraph",
          runs: [
            { id: "sep-r", kind: "text", text: "", noteSeparator: "separator" },
          ],
        },
      ],
      continuationSeparator: [
        {
          id: "cont-p",
          type: "paragraph",
          runs: [
            { id: "cont-t", kind: "text", text: "More: " },
            { id: "cont-r", kind: "text", text: "", noteSeparator: "continuationSeparator" },
          ],
        },
      ],
      continuationNotice: [
        { id: "notice-p", type: "paragraph", runs: [{ id: "notice-r", kind: "text", text: "(continued)" }] },
      ],
    };
    const layout = projectDocumentLayout(document, 120);
    const first = layout.pages[0]!;
    expect(first.footnoteSeparatorLine).toBe(true);
    expect(first.footnoteBlocks?.some((block) => block.blockId.startsWith("separator:"))).toBe(false);
    const pagesWithNotice = layout.pages.filter((page) =>
      (page.footnoteBlocks ?? []).some((block) => block.blockId.startsWith("notice:")),
    );
    expect(pagesWithNotice.length).toBeGreaterThan(0);
    expect(blockTexts(pagesWithNotice[0]!.footnoteBlocks)).toContain("(continued)");
    const continuationPage = layout.pages.find((page) =>
      page.footnoteContinuedFromPrevious,
    );
    expect(continuationPage).toBeDefined();
    expect(
      continuationPage!.footnoteSeparatorBlocks?.some((block) =>
        block.blockId.startsWith("continuationSeparator:"),
      ),
    ).toBe(true);
    expect(continuationPage!.footnoteSeparatorLine).toBe(false);
  });

  it("applies section-specific note numbering overrides and eachPage restarts", () => {
    const first = createEditorParagraph("one");
    const second = createEditorParagraph("two");
    const third = createEditorParagraph("three");
    const fourth = createEditorParagraph("four");
    const note1 = createEditorFootnote([createEditorParagraph("n1")]);
    const note2 = createEditorFootnote([createEditorParagraph("n2")]);
    const note3 = createEditorFootnote([createEditorParagraph("n3")]);
    const note4 = createEditorFootnote([createEditorParagraph("n4")]);
    first.runs.push(createFootnoteReferenceRun(note1.id, "?"));
    second.runs.push(createFootnoteReferenceRun(note2.id, "?"));
    third.runs.push(createFootnoteReferenceRun(note3.id, "?"));
    fourth.runs.push(createFootnoteReferenceRun(note4.id, "?"));
    const base = createEditorDocument([first, second, third, fourth]);
    const section = getDocumentSections(base)[0]!;
    const document: EditorDocument = {
      ...base,
      sections: [
        {
          ...section,
          id: "s0",
          blocks: [first, second],
          footnoteSettings: {
            numberFormat: "upperRoman",
            startAt: 3,
            restart: "continuous",
          },
        },
        {
          ...section,
          id: "s1",
          breakType: "nextPage",
          blocks: [third, fourth],
          footnoteSettings: {
            numberFormat: "lowerLetter",
            startAt: 1,
            restart: "eachSection",
          },
        },
      ],
      footnotes: {
        items: {
          [note1.id]: note1,
          [note2.id]: note2,
          [note3.id]: note3,
          [note4.id]: note4,
        },
        settings: { numberFormat: "decimal", startAt: 1 },
      },
    };
    const numbered = renumberFootnotes(document);
    expect(
      collectFootnoteReferences(numbered).map((entry) => entry.run.text),
    ).toEqual(["III", "IV", "a", "b"]);

    const paged = createEditorDocument([
      createEditorParagraph("first page"),
      createEditorParagraph("second page"),
    ]);
    const p1 = paged.sections![0]!.blocks[0] as EditorParagraphNode;
    const p2 = paged.sections![0]!.blocks[1] as EditorParagraphNode;
    p2.style = { pageBreakBefore: true };
    const n1 = createEditorFootnote([createEditorParagraph("n1")]);
    const n2 = createEditorFootnote([createEditorParagraph("n2")]);
    const n3 = createEditorFootnote([createEditorParagraph("n3")]);
    p1.runs.push(createFootnoteReferenceRun(n1.id, "?"));
    p1.runs.push(createFootnoteReferenceRun(n2.id, "?"));
    p2.runs.push(createFootnoteReferenceRun(n3.id, "?"));
    paged.footnotes = {
      items: { [n1.id]: n1, [n2.id]: n2, [n3.id]: n3 },
      settings: { restart: "eachPage", startAt: 1 },
    };
    const layout = projectDocumentLayout(paged);
    expect(layout.pages.length).toBeGreaterThanOrEqual(2);
    const eachPage = renumberFootnotesForDocument(paged);
    expect(
      collectFootnoteReferences(eachPage).map((entry) => entry.run.text),
    ).toEqual(["1", "2", "1"]);
  });

  it("round-trips section note properties and applies beneathText, noEndnote and footnoteColumns", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}" xmlns:w15="${W15}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr><w:footnotePr><w:pos w:val="beneathText"/><w:numFmt w:val="lowerRoman"/><w:numStart w:val="2"/><w:numRestart w:val="eachPage"/></w:footnotePr><w:endnotePr><w:pos w:val="sectEnd"/><w:numFmt w:val="upperLetter"/><w:numRestart w:val="eachSect"/></w:endnotePr><w:noEndnote/><w15:footnoteColumns w:val="2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    const section = getDocumentSections(document)[0]!;
    expect(section.footnoteSettings).toEqual({
      position: "beneathText",
      numberFormat: "lowerRoman",
      startAt: 2,
      restart: "eachPage",
    });
    expect(section.endnoteSettings).toEqual({
      position: "sectEnd",
      numberFormat: "upperLetter",
      restart: "eachSection",
    });
    expect(section.noEndnote).toBe(true);
    expect(section.footnoteColumns).toBe(2);
    const exported = await exportEditorDocumentToDocx(document);
    const xml = (await xmlPart(exported, "word/document.xml")) ?? "";
    expect(xml).toContain('<w:footnotePr><w:pos w:val="beneathText"/><w:numFmt w:val="lowerRoman"/><w:numStart w:val="2"/><w:numRestart w:val="eachPage"/></w:footnotePr>');
    expect(xml).toContain('<w:endnotePr><w:pos w:val="sectEnd"/><w:numFmt w:val="upperLetter"/><w:numRestart w:val="eachSect"/></w:endnotePr>');
    expect(xml).toContain("<w:noEndnote/>");
    expect(xml).toContain('<w15:footnoteColumns');
    expect(xml).toContain('w:val="2"');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedSection = getDocumentSections(reopened)[0]!;
    expect(reopenedSection.footnoteSettings).toEqual(section.footnoteSettings);
    expect(reopenedSection.endnoteSettings).toEqual(section.endnoteSettings);
    expect(reopenedSection.noEndnote).toBe(true);
    expect(reopenedSection.footnoteColumns).toBe(2);

    const buildFootnoteDoc = (position: "pageBottom" | "beneathText", columns?: number) => {
      const p = createEditorParagraph("short body");
      const notes = Array.from({ length: 4 }, (_, index) =>
        createEditorFootnote([
          createEditorParagraph(`note ${index + 1} ` + "long text ".repeat(80)),
        ]),
      );
      p.runs.push(...notes.map((note, index) => createFootnoteReferenceRun(note.id, String(index + 1))));
      const doc = createEditorDocument([p]);
      const base = getDocumentSections(doc)[0]!;
      doc.sections = [
        {
          ...base,
          pageSettings: {
            ...base.pageSettings,
            height: 320,
            margins: { ...base.pageSettings.margins, top: 48, bottom: 48 },
          },
          footnoteSettings: { position },
          ...(columns ? { footnoteColumns: columns } : {}),
        },
      ];
      doc.footnotes = {
        items: Object.fromEntries(notes.map((note) => [note.id, note])),
      };
      return doc;
    };
    const defaultLayout = projectDocumentLayout(buildFootnoteDoc("pageBottom"));
    const beneathLayout = projectDocumentLayout(buildFootnoteDoc("beneathText"));
    expect(defaultLayout.pages[0]!.footnoteSeparatorTop).toBe(
      defaultLayout.pages[0]!.bodyBottom,
    );
    expect(beneathLayout.pages[0]!.footnoteSeparatorTop!).toBeLessThan(
      defaultLayout.pages[0]!.footnoteSeparatorTop!,
    );
    const columnLayout = projectDocumentLayout(buildFootnoteDoc("pageBottom", 2));
    expect(columnLayout.pages[0]!.footnoteColumns).toBe(2);
    const columns = new Set(
      (columnLayout.pages[0]!.footnoteBlocks ?? []).map((block) => block.columnIndex ?? 0),
    );
    expect(columns.has(1)).toBe(true);

    const suppressed = createEditorDocument([
      createEditorParagraph("section one"),
      createEditorParagraph("section two"),
    ]);
    const s0 = suppressed.sections![0]!;
    const b0 = s0.blocks[0] as EditorParagraphNode;
    const b1 = s0.blocks[1] as EditorParagraphNode;
    const end1 = { id: "end:1", blocks: [createEditorParagraph("SUPPRESSED")] };
    const end2 = { id: "end:2", blocks: [createEditorParagraph("VISIBLE")] };
    b0.runs.push({
      id: "ref1",
      kind: "endnoteReference",
      text: "1",
      endnoteReference: { endnoteId: end1.id },
    });
    b1.runs.push({
      id: "ref2",
      kind: "endnoteReference",
      text: "2",
      endnoteReference: { endnoteId: end2.id },
    });
    suppressed.sections = [
      { ...s0, id: "s0", blocks: [b0], noEndnote: true },
      { ...s0, id: "s1", breakType: "nextPage", blocks: [b1] },
    ];
    suppressed.endnotes = { items: { [end1.id]: end1, [end2.id]: end2 } };
    const endnoteLayout = projectDocumentLayout(suppressed);
    const allText = endnoteLayout.pages.flatMap((page) =>
      page.blocks.flatMap((block) =>
        block.sourceBlock.type === "paragraph"
          ? [block.layout?.text ?? paragraphText(block.sourceBlock)]
          : [],
      ),
    );
    expect(allText.join("\n")).toContain("VISIBLE");
    expect(allText.join("\n")).not.toContain("SUPPRESSED");
  });


  it("applies section-specific endnote overrides", () => {
    const first = createEditorParagraph("one");
    const second = createEditorParagraph("two");
    const e1 = { id: "e1", blocks: [createEditorParagraph("e1")] };
    const e2 = { id: "e2", blocks: [createEditorParagraph("e2")] };
    first.runs.push({
      id: "r1",
      kind: "endnoteReference",
      text: "?",
      endnoteReference: { endnoteId: e1.id },
    });
    second.runs.push({
      id: "r2",
      kind: "endnoteReference",
      text: "?",
      endnoteReference: { endnoteId: e2.id },
    });
    const base = createEditorDocument([first, second]);
    const section = getDocumentSections(base)[0]!;
    const document: EditorDocument = {
      ...base,
      sections: [
        {
          ...section,
          id: "s0",
          blocks: [first],
          endnoteSettings: { numberFormat: "upperRoman", startAt: 2 },
        },
        {
          ...section,
          id: "s1",
          breakType: "nextPage",
          blocks: [second],
          endnoteSettings: { numberFormat: "decimal", restart: "eachSection" },
        },
      ],
      endnotes: {
        items: { [e1.id]: e1, [e2.id]: e2 },
        settings: { numberFormat: "lowerLetter" },
      },
    };
    const numbered = renumberEndnotes(document);
    expect(
      collectEndnoteReferences(numbered).map((entry) => entry.run.text),
    ).toEqual(["II", "1"]);
  });

  it("round-trips document-level note position settings", async () => {
    const buffer = await buildDocx({
      "word/document.xml": `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
      "word/settings.xml": `<w:settings xmlns:w="${W}"><w:footnotePr><w:pos w:val="beneathText"/><w:numRestart w:val="eachPage"/></w:footnotePr><w:endnotePr><w:pos w:val="docEnd"/></w:endnotePr></w:settings>`,
    });
    const document = await importDocxToEditorDocument(buffer);
    expect(document.footnotes?.settings).toMatchObject({
      position: "beneathText",
      restart: "eachPage",
    });
    expect(document.endnotes?.settings).toMatchObject({ position: "docEnd" });
    const exported = await exportEditorDocumentToDocx(document);
    const settingsXml = (await xmlPart(exported, "word/settings.xml")) ?? "";
    expect(settingsXml).toContain('<w:pos w:val="beneathText"/>');
    expect(settingsXml).toContain('<w:numRestart w:val="eachPage"/>');
    expect(settingsXml).toContain('<w:pos w:val="docEnd"/>');
  });
});
