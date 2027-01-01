import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { EditorDocument, EditorState } from "@/core/model.js";
import {
  getDocumentParagraphs,
  getParagraphText,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { deleteBackward } from "@/core/commands/textDeletion.js";
import { toggleTextStyle } from "@/core/commands/textFormatting.js";
import {
  setParagraphStyle,
  updateSectionSettings,
} from "@/core/commands/block.js";

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t xml:space="preserve">Locked </w:t></w:r>
      <w:permStart w:id="1" w:edGrp="everyone"/>
      <w:r><w:t>Fill in here.</w:t></w:r>
      <w:permEnd w:id="1"/>
      <w:r><w:t xml:space="preserve"> Locked end.</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">Name: </w:t></w:r>
      <w:permStart w:id="2" w:ed="Alice"/>
      <w:r><w:t>Alice only</w:t></w:r>
      <w:permEnd w:id="2"/>
    </w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

async function buildPermissionDocx(
  mode = "readOnly",
  documentXml = DOCUMENT_XML,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>',
  );
  zip.file("word/document.xml", documentXml);
  zip.file(
    "word/settings.xml",
    `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="${mode}" w:enforcement="1"/><w:defaultTabStop w:val="720"/></w:settings>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function selectOffsets(
  state: EditorState,
  paragraphIndex: number,
  start: number,
  end = start,
): EditorState {
  const paragraph = getDocumentParagraphs(state.document)[paragraphIndex]!;
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, start),
      focus: paragraphOffsetToPosition(paragraph, end),
    },
  };
}

function paragraphTexts(document: EditorDocument): string[] {
  return getDocumentParagraphs(document).map(getParagraphText);
}

describe("editable permission ranges", () => {
  it("imports permStart/permEnd ranges with group and editor attributes", async () => {
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx(),
    );
    const registry = document.permissionRanges!;
    expect(registry.order).toHaveLength(2);
    const everyone = registry.items[registry.order[0]!]!;
    expect(everyone).toMatchObject({
      editorGroup: "everyone",
      docxIdHint: 1,
      start: { offset: 7 },
      end: { offset: 20 },
    });
    const named = registry.items[registry.order[1]!]!;
    expect(named).toMatchObject({
      editor: "Alice",
      docxIdHint: 2,
      start: { offset: 6 },
      end: { offset: 16 },
    });
    expect(paragraphTexts(document)).toEqual([
      "Locked Fill in here. Locked end.",
      "Name: Alice only",
    ]);
    // Marker runs are stripped from the model.
    expect(getDocumentParagraphs(document)[0]!.runs).toHaveLength(3);
  });

  it("allows edits inside matching ranges and rejects edits outside them", async () => {
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx(),
    );
    const base = createEditorStateFromDocument(document);
    const inside = selectOffsets(base, 0, 10);
    expect(isDocumentTextLocked(inside)).toBe(false);
    const inserted = insertTextAtSelection(inside, "X");
    expect(paragraphTexts(inserted.document)[0]).toBe(
      "Locked FilXl in here. Locked end.",
    );
    expect(
      inserted.document.permissionRanges!.items[
        inserted.document.permissionRanges!.order[0]!
      ]!.end!.offset,
    ).toBe(21);

    // A range inside a paragraph does not open the rest of that paragraph or
    // the document-wide section properties.
    expect(setParagraphStyle(inside, "align", "center")).toBe(inside);
    expect(
      updateSectionSettings(inside, 0, {
        pageSettings: { width: 500 },
      }),
    ).toBe(inside);

    const outside = selectOffsets(base, 0, 2);
    expect(isDocumentTextLocked(outside)).toBe(true);
    expect(insertTextAtSelection(outside, "X")).toBe(outside);
    expect(deleteBackward(outside)).toBe(outside);
    expect(toggleTextStyle(outside, "bold")).toBe(outside);

    // Backspace at the start of an exception would delete protected text.
    const atStart = selectOffsets(base, 0, 7);
    expect(isDocumentTextLocked(atStart)).toBe(false);
    expect(deleteBackward(atStart)).toBe(atStart);

    // Typing at the end boundary goes inside the range.
    const atEnd = selectOffsets(base, 0, 20);
    expect(isDocumentTextLocked(atEnd)).toBe(false);
    const extended = insertTextAtSelection(atEnd, "!");
    expect(paragraphTexts(extended.document)[0]).toBe(
      "Locked Fill in here.! Locked end.",
    );
    expect(
      extended.document.permissionRanges!.items[
        extended.document.permissionRanges!.order[0]!
      ]!.end!.offset,
    ).toBe(21);
  });

  it("matches named editors case-insensitively against state.author", async () => {
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx(),
    );
    const base = createEditorStateFromDocument(document);
    const named = selectOffsets(base, 1, 9);
    expect(isDocumentTextLocked(named)).toBe(true);
    expect(insertTextAtSelection(named, "X")).toBe(named);
    const alice = { ...named, author: " alice " };
    expect(isDocumentTextLocked(alice)).toBe(false);
    const inserted = insertTextAtSelection(alice, "X");
    expect(paragraphTexts(inserted.document)[1]).toBe("Name: AliXce only");
    const bob = { ...named, author: "Bob" };
    expect(insertTextAtSelection(bob, "X")).toBe(bob);
  });

  it("imports run-level markers, column attributes and open ranges", async () => {
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t xml:space="preserve">Before </w:t><w:permStart w:id="5" w:edGrp="everyone"/><w:t>Run</w:t></w:r>
      <w:r><w:t xml:space="preserve"> level</w:t></w:r>
      <w:r><w:permEnd w:id="5"/><w:t xml:space="preserve"> after</w:t></w:r>
    </w:p>
    <w:p>
      <w:permStart w:id="6" w:ed="Bob" w:colFirst="1" w:colLast="2"/>
      <w:r><w:t>Open end</w:t></w:r>
    </w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx("readOnly", documentXml),
    );
    const registry = document.permissionRanges!;
    expect(registry.order).toHaveLength(2);
    expect(registry.items[registry.order[0]!]).toMatchObject({
      editorGroup: "everyone",
      start: { offset: 7 },
      end: { offset: 16 },
    });
    const open = registry.items[registry.order[1]!]!;
    expect(open).toMatchObject({
      editor: "Bob",
      colFirst: 1,
      colLast: 2,
      start: { offset: 0 },
    });
    expect(open.end).toBeUndefined();
    expect(paragraphTexts(document)).toEqual([
      "Before Run level after",
      "Open end",
    ]);

    // The open range extends to the end of its story for its named editor.
    const state = {
      ...createEditorStateFromDocument(document),
      author: "Bob",
    };
    expect(isDocumentTextLocked(selectOffsets(state, 1, 4))).toBe(false);
    expect(
      paragraphTexts(
        insertTextAtSelection(selectOffsets(state, 1, 4), "X").document,
      )[1],
    ).toBe("OpenX end");

    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const xml = await canonical.file("word/document.xml")!.async("string");
    expect(xml).toContain('w:ed="Bob"');
    expect(xml).toContain('w:colFirst="1"');
    expect(xml).toContain('w:colLast="2"');
    expect(xml.match(/<w:permEnd\b/g)).toHaveLength(1);
    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    const reimportedRegistry = reimported.permissionRanges!;
    expect(
      reimportedRegistry.items[reimportedRegistry.order[1]!],
    ).toMatchObject({
      editor: "Bob",
      colFirst: 1,
      colLast: 2,
    });
    expect(
      reimportedRegistry.items[reimportedRegistry.order[1]!]!.end,
    ).toBeUndefined();
  });

  it("honors exceptions in comments mode as well as read-only mode", async () => {
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx("comments"),
    );
    const base = createEditorStateFromDocument(document);
    const inside = selectOffsets(base, 0, 10);
    expect(isDocumentTextLocked(inside)).toBe(false);
    expect(paragraphTexts(insertTextAtSelection(inside, "X").document)[0]).toBe(
      "Locked FilXl in here. Locked end.",
    );
    const outside = selectOffsets(base, 0, 2);
    expect(isDocumentTextLocked(outside)).toBe(true);
    expect(insertTextAtSelection(outside, "X")).toBe(outside);
  });

  it("round-trips permission ranges through canonical and source-backed DOCX export", async () => {
    const document = await importDocxToEditorDocument(
      await buildPermissionDocx(),
    );
    const canonical = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const canonicalXml = await canonical
      .file("word/document.xml")!
      .async("string");
    expect(canonicalXml).toContain('w:permStart w:id="1" w:edGrp="everyone"');
    expect(canonicalXml).toContain('w:permStart w:id="2" w:ed="Alice"');
    expect(canonicalXml.match(/<w:permEnd\b/g)).toHaveLength(2);

    const reimported = await importDocxToEditorDocument(
      await canonical.generateAsync({ type: "arraybuffer" }),
    );
    expect(paragraphTexts(reimported)).toEqual(paragraphTexts(document));
    const registry = reimported.permissionRanges!;
    expect(registry.order).toHaveLength(2);
    expect(registry.items[registry.order[0]!]).toMatchObject({
      editorGroup: "everyone",
      start: { offset: 7 },
      end: { offset: 20 },
    });
    expect(registry.items[registry.order[1]!]).toMatchObject({
      editor: "Alice",
      start: { offset: 6 },
      end: { offset: 16 },
    });

    const preserved = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const preservedXml = await preserved
      .file("word/document.xml")!
      .async("string");
    expect(preservedXml).toContain('w:edGrp="everyone"');
    expect(preservedXml).toContain('w:ed="Alice"');
    expect(preservedXml.match(/<w:permEnd\b/g)).toHaveLength(2);

    // An edit inside the range is reflected in source-backed output too.
    const state = createEditorStateFromDocument(document);
    const edited = insertTextAtSelection(selectOffsets(state, 0, 10), "X");
    const editedZip = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(edited.document),
    );
    const editedXml = await editedZip
      .file("word/document.xml")!
      .async("string");
    expect(editedXml).toContain("FilXl in here.");
    expect(editedXml).toContain('w:edGrp="everyone"');
  });
});
