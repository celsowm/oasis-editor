import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { AUTO_PARAGRAPH_SPACING_PX } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import {
  getParagraphSegmentHeight,
  projectParagraphLayout,
} from "@/layoutProjection/paragraphPagination.js";

function paragraph(text: string, auto: boolean) {
  const p = createEditorParagraphFromRuns([{ text }]);
  p.style = auto
    ? {
        lineHeight: 1,
        spacingBefore: 0,
        spacingAfter: 0,
        beforeAutospacing: true,
        afterAutospacing: true,
      }
    : {
        lineHeight: 1,
        spacingBefore: AUTO_PARAGRAPH_SPACING_PX,
        spacingAfter: AUTO_PARAGRAPH_SPACING_PX,
      };
  return p;
}

describe("automatic paragraph spacing", () => {
  it("imports and exports beforeAutospacing/afterAutospacing", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
        <w:p><w:pPr><w:spacing w:before="100" w:after="100" w:beforeAutospacing="1" w:afterAutospacing="1"/></w:pPr><w:r><w:t>Auto</w:t></w:r></w:p>
        <w:sectPr/></w:body></w:document>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    const paragraph = document.sections![0]!.blocks[0] as ReturnType<
      typeof createEditorParagraph
    >;
    expect(paragraph.style).toMatchObject({
      beforeAutospacing: true,
      afterAutospacing: true,
    });
    const exported = await exportEditorDocumentToDocx(document);
    const out = await JSZip.loadAsync(exported);
    const xml = (await out.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('w:beforeAutospacing="1"');
    expect(xml).toContain('w:afterAutospacing="1"');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedParagraph = reopened.sections![0]!.blocks[0] as ReturnType<
      typeof createEditorParagraph
    >;
    expect(reopenedParagraph.style).toMatchObject({
      beforeAutospacing: true,
      afterAutospacing: true,
    });
  });

  it("uses 14 pt automatic spacing and collapses like explicit margins in layout", () => {
    const autoParagraph = paragraph("auto", true);
    const layout = projectParagraphLayout(
      autoParagraph,
      undefined,
      undefined,
      undefined,
      500,
    );
    expect(
      getParagraphSegmentHeight(
        autoParagraph,
        layout.lines,
        true,
        true,
        undefined,
      ) - layout.lines.reduce((sum, line) => sum + line.height, 0),
    ).toBeCloseTo(AUTO_PARAGRAPH_SPACING_PX * 2, 4);

    const autoLayout = projectDocumentLayout(
      createEditorDocument([paragraph("one", true), paragraph("two", true)]),
    );
    const explicitLayout = projectDocumentLayout(
      createEditorDocument([paragraph("one", false), paragraph("two", false)]),
    );
    const autoBlocks = autoLayout.pages[0]!.blocks;
    const explicitBlocks = explicitLayout.pages[0]!.blocks;
    // Automatic space before the document's first paragraph is suppressed.
    expect(autoBlocks[0]!.estimatedHeight).toBeCloseTo(
      explicitBlocks[0]!.estimatedHeight - AUTO_PARAGRAPH_SPACING_PX,
      4,
    );
    // Between paragraphs both styles collapse to the same single 14 pt gap.
    expect(autoBlocks[1]!.estimatedHeight).toBeCloseTo(
      explicitBlocks[1]!.estimatedHeight,
      4,
    );
    expect(autoBlocks[0]!.appliedSpacingBefore).toBe(0);
  });

  it("suppresses automatic space before the first paragraph of the document", () => {
    const first = createEditorParagraphFromRuns([{ text: "first" }]);
    first.style = {
      lineHeight: 1,
      spacingBefore: 0,
      beforeAutospacing: true,
    };
    const layout = projectDocumentLayout(createEditorDocument([first]));
    const block = layout.pages[0]!.blocks[0]!;
    const plain = createEditorParagraphFromRuns([{ text: "first" }]);
    plain.style = { lineHeight: 1, spacingBefore: 0 };
    const plainLayout = projectDocumentLayout(createEditorDocument([plain]));
    expect(block.estimatedHeight).toBeCloseTo(
      plainLayout.pages[0]!.blocks[0]!.estimatedHeight,
      4,
    );
  });
});
