import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  createEditorStateFromDocument,
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  paragraphOffsetToPosition,
  getParagraphText,
  type EditorState,
  type EditorParagraphNode,
} from "@/core/model.js";
import {
  insertTextAtSelection,
  insertPlainTextAtSelection,
} from "@/core/commands/textEditing.js";
import { deleteBackward, deleteForward } from "@/core/commands/textDeletion.js";
import {
  setParagraphStyle,
  splitBlockAtSelection,
  updateSectionSettings,
} from "@/core/commands/block.js";
import { toggleTextStyle } from "@/core/commands/textFormatting.js";
import { insertClipboardParagraphsAtSelection } from "@/core/commands/clipboard.js";
import { setContentControlValue } from "@/core/document/contentControlTransactions.js";
import { useEditorTransactions } from "@/ui/app/useEditorTransactions.js";

async function fixture(mode = "forms") {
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
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Form</w:t></w:r></w:p><w:sectPr/></w:body></w:document>',
  );
  zip.file(
    "word/settings.xml",
    `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="${mode}" w:enforcement="1" w:cryptProviderType="rsaAES" w:hash="abcd" w:salt="xyz"/><w:defaultTabStop w:val="720"/></w:settings>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX document protection", () => {
  it("permits filling a control in a protected form and rejects outside edits", async () => {
    const zip = await JSZip.loadAsync(await fixture("forms"));
    zip.file(
      "word/document.xml",
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:sdt><w:sdtPr><w:text/></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Inside</w:t></w:r></w:p></w:sdtContent></w:sdt><w:p><w:r><w:t>Outside</w:t></w:r></w:p><w:sectPr/></w:body></w:document>',
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    let state = createEditorStateFromDocument(document);
    const reports: string[] = [];
    const transactions = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: (next) => next,
      applyLayoutInvalidation: () => {},
      reportContentControlDiagnostic: (diagnostic) =>
        reports.push(diagnostic.code),
    });
    const select = (index: number): void => {
      const p = getDocumentParagraphs(state.document)[index]!;
      state = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(p, 0),
          focus: paragraphOffsetToPosition(p, getParagraphText(p).length),
        },
      };
    };
    select(0);
    transactions.applyTransactionalState((current) =>
      insertTextAtSelection(current, "Filled"),
    );
    expect(getDocumentParagraphs(state.document).map(getParagraphText)).toEqual(
      ["Filled", "Outside"],
    );
    expect(transactions.getHistoryState().undoStack).toHaveLength(1);
    select(1);
    const before = state;
    transactions.applyTransactionalState((current) =>
      insertTextAtSelection(current, "Rejected"),
    );
    expect(state).toBe(before);
    expect(insertTextAtSelection(before, "Rejected")).toBe(before);
    expect(toggleTextStyle(before, "bold")).toBe(before);
    expect(setParagraphStyle(before, "align", "center")).toBe(before);
    expect(splitBlockAtSelection(before)).toBe(before);
    expect(
      updateSectionSettings(before, 0, { pageSettings: { width: 500 } }),
    ).toBe(before);
    transactions.applyTransactionalState((current) => ({
      ...current,
      document: { ...current.document, metadata: { title: "Rejected" } },
    }));
    expect(reports).toContain("document-protected");
  });
  it("blocks read-only edits through transactions while allowing selection and loading another document", async () => {
    const document = await importDocxToEditorDocument(
      await fixture("readOnly"),
    );
    const paragraph = document.sections![0]!.blocks[0] as EditorParagraphNode;
    paragraph.sdtWrappers = [
      {
        groupId: "sdt:check",
        sdtPr: { subtype: { kind: "checkbox", checked: false } },
      },
    ];
    let state: EditorState = createEditorStateFromDocument(document);
    const initial = state;
    const reports: string[] = [];
    const transactions = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: (next) => next,
      applyLayoutInvalidation: () => {},
      reportContentControlDiagnostic: (diagnostic) =>
        reports.push(diagnostic.code),
    });
    transactions.applyTransactionalState((current) =>
      insertTextAtSelection(current, "x"),
    );
    transactions.applyTransactionalState((current) =>
      insertClipboardParagraphsAtSelection(current, [
        { runs: [{ text: "paste" }] },
      ]),
    );
    transactions.applyTransactionalState((current) => ({
      ...current,
      document: { ...current.document, metadata: { title: "Changed" } },
    }));
    transactions.applyTransactionalState((current) =>
      setContentControlValue(current, "sdt:check", "1"),
    );
    expect(state).toBe(initial);
    expect(transactions.getHistoryState().undoStack).toHaveLength(0);
    expect(reports).toEqual(["document-protected"]);
    expect(insertTextAtSelection(initial, "x")).toBe(initial);
    expect(insertPlainTextAtSelection(initial, "a\nb")).toBe(initial);
    expect(deleteBackward(initial)).toBe(initial);
    expect(deleteForward(initial)).toBe(initial);
    expect(splitBlockAtSelection(initial)).toBe(initial);
    expect(setParagraphStyle(initial, "align", "center")).toBe(initial);
    expect(
      insertClipboardParagraphsAtSelection(initial, [
        { runs: [{ text: "x" }] },
      ]),
    ).toBe(initial);
    transactions.applyTransactionalState((current) => ({
      ...current,
      selection: { ...current.selection },
    }));
    expect(state.document).toBe(initial.document);
    const replacement = createEditorDocument([
      createEditorParagraph("New document"),
    ]);
    transactions.applyTransactionalState((current) => ({
      ...current,
      document: replacement,
    }));
    expect(state.document).toBe(replacement);
  });

  it("imports and preserves protection metadata through rebuilt and source-backed exports", async () => {
    const input = await fixture();
    const document = await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    );
    expect(document.settings?.documentProtection).toMatchObject({
      edit: "forms",
      enforcement: true,
    });
    for (const buffer of [
      await exportEditorDocumentToDocx(document),
      await exportEditorDocumentToDocxPreservingSource(document),
    ]) {
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file("word/settings.xml")!.async("string");
      expect(xml.match(/<w:documentProtection\b/g)).toHaveLength(1);
      expect(xml).toContain('w:cryptProviderType="rsaAES"');
      expect(xml).toContain('w:hash="abcd"');
      expect(xml).toContain('w:salt="xyz"');
      expect(
        (await importDocxToEditorDocument(buffer)).settings?.documentProtection,
      ).toMatchObject({ edit: "forms", enforcement: true });
    }
  });
  it("permits editing when read-only protection is not enforced", async () => {
    const document = await importDocxToEditorDocument(
      await fixture("readOnly"),
    );
    document.settings!.documentProtection!.enforcement = false;
    let state = createEditorStateFromDocument(document);
    const transactions = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: (next) => next,
      applyLayoutInvalidation: () => {},
    });
    transactions.applyTransactionalState((current) =>
      insertTextAtSelection(current, "x"),
    );
    expect(
      (state.document.sections![0]!.blocks[0] as EditorParagraphNode).runs
        .map((run) => run.text)
        .join(""),
    ).toContain("x");
  });
});
