import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { buildCanvasTableLayout } from "@/ui/canvas/CanvasTableLayout.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function settingsXml(compat: string): string {
  return `<w:settings xmlns:w="${W}"><w:compat>${compat}</w:compat></w:settings>`;
}

function spacedParagraphs() {
  const first = createEditorParagraph("One");
  first.style = { spacingBefore: 0, spacingAfter: 12, lineHeight: 1 };
  const second = createEditorParagraph("Two");
  second.style = { spacingBefore: 12, spacingAfter: 0, lineHeight: 1 };
  return [first, second] as const;
}

async function buildDocx(settings: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}">
  <w:body>
    <w:p><w:r><w:t>Spacing body</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`,
  );
  zip.file("word/settings.xml", settings);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX w:doNotUseHTMLParagraphAutoSpacing", () => {
  it("parses the compatibility switch and preserves explicit false", () => {
    expect(
      parseSettings(settingsXml("<w:doNotUseHTMLParagraphAutoSpacing/>"))
        .doNotUseHTMLParagraphAutoSpacing,
    ).toBe(true);
    expect(
      parseSettings(
        settingsXml('<w:doNotUseHTMLParagraphAutoSpacing w:val="0"/>'),
      ).doNotUseHTMLParagraphAutoSpacing,
    ).toBe(false);
    expect(
      parseSettings(settingsXml("")).doNotUseHTMLParagraphAutoSpacing,
    ).toBeUndefined();
  });

  it("sums adjacent paragraph spacing in the body when enabled", () => {
    const [first, second] = spacedParagraphs();
    const document = createEditorDocument([first, second]);
    const collapsed = projectDocumentLayout(document).pages[0]!;
    const summedDocument = {
      ...document,
      settings: { ...document.settings, doNotUseHTMLParagraphAutoSpacing: true },
    };
    const summed = projectDocumentLayout(summedDocument).pages[0]!;

    expect(collapsed.blocks[1]!.appliedSpacingBefore).toBe(0);
    expect(summed.blocks[1]!.appliedSpacingBefore).toBe(12);
    expect(summed.height - collapsed.height).toBeCloseTo(12, 4);
  });

  it("keeps contextual spacing collapsed even when HTML auto spacing is off", () => {
    const [first, second] = spacedParagraphs();
    first.style = { ...first.style, contextualSpacing: true };
    second.style = { ...second.style, contextualSpacing: true };
    const document = createEditorDocument([first, second]);
    const summed = projectDocumentLayout({
      ...document,
      settings: { ...document.settings, doNotUseHTMLParagraphAutoSpacing: true },
    }).pages[0]!;
    expect(summed.blocks[1]!.appliedSpacingBefore).toBe(0);
  });

  it("sums adjacent paragraph spacing in table pagination and painting", () => {
    const [first, second] = spacedParagraphs();
    const table = createEditorTable([
      createEditorTableRow([createEditorTableCell([first, second])]),
    ]);
    table.style = { width: 240 };
    const document = createEditorDocument([table]);
    const summedDocument = {
      ...document,
      settings: { ...document.settings, doNotUseHTMLParagraphAutoSpacing: true },
    };
    const collapsedHeight =
      projectDocumentLayout(document).pages[0]!.blocks[0]!.estimatedHeight;
    const summedHeight =
      projectDocumentLayout(summedDocument).pages[0]!.blocks[0]!.estimatedHeight;
    expect(summedHeight - collapsedHeight).toBeCloseTo(12, 4);

    const renderGap = (doc: typeof document): number => {
      const layout = buildCanvasTableLayout({
        table,
        state: createEditorStateFromDocument(doc),
        pageIndex: 0,
        originX: 0,
        originY: 0,
        contentWidth: 624,
        estimatedHeight: 1,
      });
      const [firstParagraph, secondParagraph] = layout.cells[0]!.paragraphs;
      const firstLinesBottom = Math.max(
        ...firstParagraph!.lines.map((line) => line.top + line.height),
      );
      return secondParagraph!.originY - (firstParagraph!.originY + firstLinesBottom);
    };
    expect(renderGap(document)).toBeCloseTo(12, 4);
    expect(renderGap(summedDocument)).toBeCloseTo(24, 4);
  });

  it("round-trips enabled and explicit-disabled settings through fresh export", async () => {
    const base = createEditorDocument([createEditorParagraph("One")]);
    for (const value of [true, false]) {
      const exported = await exportEditorDocumentToDocx({
        ...base,
        settings: { doNotUseHTMLParagraphAutoSpacing: value },
      });
      const zip = await JSZip.loadAsync(exported);
      const xml = await zip.file("word/settings.xml")?.async("string");
      expect(xml).toContain(
        `<w:doNotUseHTMLParagraphAutoSpacing w:val="${Number(value)}"/>`,
      );
      const reopened = await importDocxToEditorDocument(exported);
      expect(reopened.settings?.doNotUseHTMLParagraphAutoSpacing).toBe(value);
    }
  });

  it("updates a source-backed compat setting without losing sibling compat flags", async () => {
    const buffer = await buildDocx(
      settingsXml(
        '<w:doNotUseHTMLParagraphAutoSpacing/><w:allowSpaceOfSameStyleInTable/><w14:keep xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"/>',
      ),
    );
    const imported = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(imported, buffer);
    expect(imported.settings?.doNotUseHTMLParagraphAutoSpacing).toBe(true);

    imported.settings = {
      ...imported.settings,
      doNotUseHTMLParagraphAutoSpacing: false,
    };
    const output = await exportEditorDocumentToDocxPreservingSource(imported);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")?.async("string");
    expect(xml).toContain('<w:doNotUseHTMLParagraphAutoSpacing w:val="0"/>');
    expect(xml).toContain("w:allowSpaceOfSameStyleInTable");
    expect(xml).toContain("w14:keep");
    const reopened = await importDocxToEditorDocument(output);
    expect(reopened.settings?.doNotUseHTMLParagraphAutoSpacing).toBe(false);
  });
});
