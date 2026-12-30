import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import {
  getDocumentParagraphs,
  resolveParagraphList,
} from "@/core/model.js";
import { resolveListPrefix } from "@/ui/canvas/listNumbering.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { createDocumentFieldContext } from "@/core/document/fieldDocumentContext.js";
import { createTocPageNumberResolver } from "@/core/document/tocFields.js";
import { evaluateFieldInstruction } from "@/core/document/fieldEvaluation.js";
import { createEditorParagraph } from "@/core/editorState.js";

async function buildAdvancedNumberingDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/numbering.xml",
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:abstractNum w:abstractNumId="4">
        <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/><w:lvlJc w:val="right"/></w:lvl>
        <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1.%2)"/><w:lvlJc w:val="center"/><w:isLgl/></w:lvl>
      </w:abstractNum>
      <w:num w:numId="7"><w:abstractNumId w:val="4"/><w:lvlOverride w:ilvl="1"><w:startOverride w:val="3"/><w:lvl w:ilvl="1"><w:numFmt w:val="upperLetter"/><w:lvlText w:val="(%1-%2)"/><w:lvlJc w:val="right"/></w:lvl></w:lvlOverride></w:num>
      <w:num w:numId="8"><w:abstractNumId w:val="4"/></w:num>
    </w:numbering>`,
  );
  const paragraph = (numId: string, level: number, text: string) =>
    `<w:p><w:pPr><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph("7", 0, "A")}${paragraph("7", 1, "B")}${paragraph("8", 0, "C")}${paragraph("8", 1, "D")}<w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("advanced DOCX numbering import", () => {
  it.each([true, false])(
    "restarts numbering at a section break only when enabled (%s) and resolves chapter labels",
    async (restart) => {
      const zip = new JSZip();
      const word =
        "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
      zip.file(
        "word/numbering.xml",
        `<w:numbering xmlns:w="${word}" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">
      <w:abstractNum w:abstractNumId="1" w15:restartNumberingAfterBreak="${Number(restart)}">
        <w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
      </w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
      );
      const heading = (
        name: string,
        end: boolean,
      ) => `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:numId w:val="5"/></w:numPr>${end ? "<w:sectPr/>" : ""}</w:pPr>
      <w:bookmarkStart w:id="1" w:name="${name}"/><w:r><w:t>${name}</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p>`;
      zip.file(
        "word/document.xml",
        `<w:document xmlns:w="${word}"><w:body>${heading("First", true)}${heading("Second", false)}
      <w:sectPr><w:pgNumType w:fmt="upperRoman" w:start="7" w:chapStyle="1" w:chapSep="period"/></w:sectPr></w:body></w:document>`,
      );
      const doc = await importDocxToEditorDocument(
        await zip.generateAsync({ type: "arraybuffer" }),
      );
      const footer = createEditorParagraph("1");
      footer.runs[0] = {
        ...footer.runs[0]!,
        kind: "field",
        field: { type: "PAGE" },
      };
      doc.sections![1]!.footer = [footer];
      for (const current of [
        doc,
        await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
      ]) {
        const [first, second] = getDocumentParagraphs(current);
        expect(resolveListPrefix(first!, current)).toBe("3.");
        expect(resolveListPrefix(second!, current)).toBe(restart ? "3." : "4.");
        const layout = projectDocumentLayout(current);
        const context = createDocumentFieldContext(current, layout);
        const label = restart ? "3.VII" : "4.VII";
        expect(layout.pages[1]!.footerBlocks?.[0]?.layout?.text).toBe(label);
        expect(
          evaluateFieldInstruction("PAGE", context.forPage(1), "old").text,
        ).toBe(label);
        expect(
          evaluateFieldInstruction("PAGEREF Second", context.forPage(0), "old")
            .text,
        ).toBe(label);
        expect(createTocPageNumberResolver(current, layout)(second!.id)).toBe(
          label,
        );
      }
    },
  );
  it("cancels inherited numbering for numId 0 without advancing the list, including after export", async () => {
    const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const zip = await JSZip.loadAsync(await buildAdvancedNumberingDocx());
    zip.file(
      "word/styles.xml",
      `<w:styles xmlns:w="${word}"><w:style w:type="paragraph" w:styleId="Numbered"><w:name w:val="Numbered"/><w:pPr><w:numPr><w:numId w:val="7"/></w:numPr></w:pPr></w:style></w:styles>`,
    );
    const paragraphs = ["One", "Off", "Two"].map(
      (text, index) =>
        `<w:p><w:pPr><w:pStyle w:val="Numbered"/>${index === 1 ? '<w:numPr><w:numId w:val="0"/></w:numPr>' : ""}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`,
    );
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="${word}"><w:body>${paragraphs.join("")}</w:body></w:document>`,
    );
    const doc = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    for (const current of [
      doc,
      await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
    ]) {
      const [first, off, second] = getDocumentParagraphs(current);
      expect(resolveListPrefix(first!, current)).toBe("I.");
      expect(resolveListPrefix(off!, current)).toBe("");
      expect(resolveListPrefix(second!, current)).toBe("II.");
    }
  });
  it("inherits the list instance for level-only numPr overrides across styles", async () => {
    const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const zip = await JSZip.loadAsync(await buildAdvancedNumberingDocx());
    zip.file(
      "word/numbering.xml",
      `<w:numbering xmlns:w="${word}">
        <w:abstractNum w:abstractNumId="1">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/></w:lvl>
          <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1.%2."/></w:lvl>
        </w:abstractNum>
        <w:num w:numId="5"><w:abstractNumId w:val="1"/></w:num>
      </w:numbering>`,
    );
    zip.file(
      "word/styles.xml",
      `<w:styles xmlns:w="${word}">
        <w:style w:type="paragraph" w:styleId="BaseList"><w:name w:val="BaseList"/><w:pPr><w:numPr><w:numId w:val="5"/></w:numPr></w:pPr></w:style>
        <w:style w:type="paragraph" w:styleId="DerivedList"><w:name w:val="DerivedList"/><w:basedOn w:val="BaseList"/></w:style>
        <w:style w:type="paragraph" w:styleId="LevelOverride"><w:name w:val="LevelOverride"/><w:basedOn w:val="BaseList"/><w:pPr><w:numPr><w:ilvl w:val="1"/></w:numPr></w:pPr></w:style>
      </w:styles>`,
    );
    const paragraph = (style: string, extra: string, text: string) =>
      `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="${word}"><w:body>
        ${paragraph("BaseList", "", "First")}
        ${paragraph("BaseList", '<w:numPr><w:ilvl w:val="1"/></w:numPr>', "Sub")}
        ${paragraph("DerivedList", '<w:numPr><w:ilvl w:val="1"/></w:numPr>', "Sub two")}
        ${paragraph("LevelOverride", "", "Sub three")}
        ${paragraph("BaseList", '<w:numPr><w:numId w:val="0"/><w:ilvl w:val="1"/></w:numPr>', "Off")}
        ${paragraph("BaseList", "", "Second")}
      </w:body></w:document>`,
    );
    const doc = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    for (const current of [
      doc,
      await importDocxToEditorDocument(await exportEditorDocumentToDocx(doc)),
    ]) {
      const [first, sub, subTwo, subThree, off, second] =
        getDocumentParagraphs(current);
      expect(resolveParagraphList(first!, current.styles)).toMatchObject({
        instanceId: "5",
        level: 0,
      });
      for (const overridden of [sub!, subTwo!]) {
        expect(overridden.list).toMatchObject({
          instanceId: "5",
          level: 1,
          format: "lowerLetter",
          levelText: "%1.%2.",
        });
      }
      for (const overridden of [sub!, subTwo!, subThree!]) {
        expect(resolveParagraphList(overridden, current.styles)).toMatchObject({
          instanceId: "5",
          level: 1,
          format: "lowerLetter",
          levelText: "%1.%2.",
        });
      }
      expect(off!.list).toBeUndefined();
      expect(
        [first!, sub!, subTwo!, subThree!, off!, second!].map((paragraph) =>
          resolveListPrefix(paragraph, current),
        ),
      ).toEqual(["I.", "I.a.", "I.b.", "I.c.", "", "II."]);
    }
  });

  it("imports instances, composite patterns, alignment, legal mode and level overrides", async () => {
    const document = await importDocxToEditorDocument(
      await buildAdvancedNumberingDocx(),
    );
    const [first, overridden, restarted, legal] =
      getDocumentParagraphs(document);

    expect(first!.list).toMatchObject({
      instanceId: "7",
      format: "upperRoman",
      levelText: "%1.",
      alignment: "right",
    });
    expect(overridden!.list).toMatchObject({
      instanceId: "7",
      format: "upperLetter",
      startAt: 3,
      levelText: "(%1-%2)",
      alignment: "right",
    });
    expect(restarted!.list?.instanceId).toBe("8");
    expect(legal!.list).toMatchObject({
      instanceId: "8",
      legal: true,
      levelText: "%1.%2)",
      alignment: "center",
    });
    expect(resolveListPrefix(first!, document)).toBe("I.");
    expect(resolveListPrefix(overridden!, document)).toBe("(I-C)");
    // Word shares counters between w:num instances of the same abstract list.
    expect(resolveListPrefix(restarted!, document)).toBe("II.");
    expect(resolveListPrefix(legal!, document)).toBe("2.1)");
  });
});
