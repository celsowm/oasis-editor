import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type {
  EditorDocument,
  EditorParagraphNode,
  EditorState,
} from "@/core/model.js";
import {
  getDocumentParagraphs,
  getEditableBlocksForZone,
  getParagraphText,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { setContentControlValue } from "@/core/document/contentControlTransactions.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { toggleTextStyle } from "@/core/commands/textFormatting.js";
import { splitBlockAtSelection } from "@/core/commands/block.js";
import { deleteBackward } from "@/core/commands/textDeletion.js";
import { insertClipboardParagraphsAtSelection } from "@/core/commands/clipboard.js";
import { applyTableAwareParagraphEdit } from "@/app/controllers/tableOpsMutationCommands.js";
import { takeEditorRedoStep, takeEditorUndoStep } from "@/ui/editorHistory.js";
import { useEditorTransactions } from "@/ui/app/useEditorTransactions.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PACKAGE_REL_NS =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_REL_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const DATASTORE_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/customXml";

async function buildBoundDocx(
  options: {
    peer?: boolean;
    lock?: string;
    xpath?: string;
    cached?: string;
  } = {},
): Promise<ArrayBuffer> {
  const {
    peer,
    lock,
    xpath = "/c:customer/c:name",
    cached = "Alice",
  } = options;
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="${PACKAGE_REL_NS}">
      <Relationship Id="rIdOffice" Type="${OFFICE_REL_NS}/officeDocument" Target="word/document.xml"/>
    </Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${WORD_NS}"><w:body>
      <w:sdt>
        <w:sdtPr>
          <w:tag w:val="customer-name"/>
          ${lock ? `<w:lock w:val="${lock}"/>` : ""}
          <w:dataBinding w:prefixMappings="xmlns:c='urn:customer'" w:xpath="${xpath}" w:storeItemID="{AB120001-1250-4DE1-A0B0-21EB7A80026D}"/>
          <w:text/>
        </w:sdtPr>
        <w:sdtContent><w:p><w:r><w:t>${cached}</w:t></w:r></w:p></w:sdtContent>
      </w:sdt>
      ${
        peer
          ? `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc><w:tcPr/>
        <w:p><w:sdt><w:sdtPr><w:tag w:val="customer-table"/>
        <w:dataBinding w:prefixMappings="xmlns:x='urn:customer'" w:xpath="/x:customer[1]/x:name[1]/text()" w:storeItemID="{ab120001-1250-4de1-a0b0-21eb7a80026d}"/><w:text/>
        </w:sdtPr><w:sdtContent><w:r><w:t>${cached}</w:t></w:r></w:sdtContent></w:sdt></w:p>
        </w:tc></w:tr></w:tbl>`
          : ""
      }
      <w:p><w:r><w:t>Outside controls</w:t></w:r></w:p>
      <w:sectPr/>
    </w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${PACKAGE_REL_NS}">
      <Relationship Id="rIdData" Type="${OFFICE_REL_NS}/customXml" Target="../customXml/item1.xml"/>
    </Relationships>`,
  );
  zip.file(
    "customXml/item1.xml",
    `<customer xmlns="urn:customer"><name>Alice</name></customer>`,
  );
  zip.file(
    "customXml/itemProps1.xml",
    `<ds:datastoreItem xmlns:ds="${DATASTORE_NS}" ds:itemID="{AB120001-1250-4DE1-A0B0-21EB7A80026D}"/>`,
  );
  zip.file(
    "customXml/_rels/item1.xml.rels",
    `<Relationships xmlns="${PACKAGE_REL_NS}">
      <Relationship Id="rIdProps" Type="${OFFICE_REL_NS}/customXmlProps" Target="itemProps1.xml"/>
    </Relationships>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("source-backed custom XML binding", () => {
  it("writes an edited bound SDT into the final customXml package part", async () => {
    const input = await buildBoundDocx();
    const document = await importDocxToEditorDocument(input);
    await attachDocxSourcePackage(document, input);

    const paragraph = document.sections![0]!.blocks[0] as EditorParagraphNode;
    expect(paragraph.sdtWrappers![0]!.sdtPr.dataBinding).toEqual({
      prefixMappings: "xmlns:c='urn:customer'",
      xpath: "/c:customer/c:name",
      storeItemID: "{AB120001-1250-4DE1-A0B0-21EB7A80026D}",
    });
    paragraph.runs[0]!.text = "Bob";

    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const customXml = await output.file("customXml/item1.xml")?.async("string");
    const documentXml = await output.file("word/document.xml")?.async("string");

    expect(customXml).toContain(">Bob<");
    expect(customXml).not.toContain(">Alice<");
    expect(documentXml).toContain("Bob");
    expect(documentXml).toContain("<w:dataBinding ");
    expect(documentXml).toContain(
      'w:storeItemID="{AB120001-1250-4DE1-A0B0-21EB7A80026D}"',
    );
  });
});

async function openBoundDocument(
  options?: Parameters<typeof buildBoundDocx>[0],
): Promise<EditorDocument> {
  const input = await buildBoundDocx(options);
  return attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
}

function createTransactions(document: EditorDocument) {
  let state = createEditorStateFromDocument(document);
  const reports: string[] = [];
  const transactions = useEditorTransactions({
    stateSnapshot: () => state,
    commitState: (next) => {
      state = next;
    },
    cloneState: cloneEditorState,
    applyLayoutInvalidation: () => {},
    reportContentControlDiagnostic: (diagnostic) =>
      reports.push(diagnostic.code),
  });
  return {
    state: () => state,
    reports,
    paragraphs: () => getDocumentParagraphs(state.document),
    select: (index: number, start = 0, end?: number) => {
      const paragraph = getDocumentParagraphs(state.document)[index]!;
      state = {
        ...state,
        selection: {
          anchor: paragraphOffsetToPosition(paragraph, start),
          focus: paragraphOffsetToPosition(
            paragraph,
            end ?? getParagraphText(paragraph).length,
          ),
        },
      };
    },
    edit: (edit: (state: EditorState) => EditorState) =>
      transactions.applyTransactionalState((current) =>
        applyTableAwareParagraphEdit(current, getEditableBlocksForZone, edit),
      ),
    transact: (edit: (state: EditorState) => EditorState) =>
      transactions.applyTransactionalState(edit),
    update: (updater: (document: EditorDocument) => EditorDocument) =>
      transactions.applyTransactionalState((current) => ({
        ...current,
        document: updater(current.document),
      })),
    moveHistory: (operation: typeof takeEditorUndoStep) => {
      const step = operation(transactions.getHistoryState(), state);
      expect(step).not.toBeNull();
      transactions.updateHistoryState(() => step!.history);
      transactions.applyHistoryState(step!.nextState);
    },
    history: transactions.getHistoryState,
  };
}

const itemPath = "customXml/item1.xml";

it("commits a temporary bound text edit, peer refresh and wrapper removal together", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string")).replace(
    "<w:text/>",
    "<w:temporary/><w:text/>",
  );
  zip.file("word/document.xml", xml);
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  editor.select(0);
  editor.edit((state) => insertTextAtSelection(state, "First edit"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "First edit",
    "First edit",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers).toBeUndefined();
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">First edit<");
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.temporary).toBe(true);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Alice",
    "Alice",
  ]);
  editor.moveHistory(takeEditorRedoStep);
  const output = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const reopened = await importDocxToEditorDocument(output);
  expect(getDocumentParagraphs(reopened)[0]!.sdtWrappers).toBeUndefined();
});

it("removes a temporary inline text wrapper inside a table after synchronizing", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string")).replace(
    'w:tag w:val="customer-table"/>',
    'w:tag w:val="customer-table"/><w:temporary/>',
  );
  zip.file("word/document.xml", xml);
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  editor.select(1);
  editor.edit((state) => insertTextAtSelection(state, "Table edit"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Table edit",
    "Table edit",
  ]);
  expect(editor.paragraphs()[1]!.runs[0]!.sdtWrappers).toBeUndefined();
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">Table edit<");
  editor.moveHistory(takeEditorUndoStep);
  expect(
    editor.paragraphs()[1]!.runs[0]!.sdtWrappers![0]!.sdtPr.temporary,
  ).toBe(true);
});

it("updates a temporary bound checkbox and removes its wrapper in one history step", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w:temporary/><w14:checkbox xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w14:checked w14:val="0"/></w14:checkbox>',
    )
    .replace(">Alice<", ">☐<")
    .replace(">Alice<", ">0<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>0</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  const id = editor.paragraphs()[0]!.sdtWrappers![0]!.groupId;
  editor.transact((state) => setContentControlValue(state, id, "1"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "☒",
    "1",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers).toBeUndefined();
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">1<");
  expect(editor.history().undoStack).toHaveLength(1);
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "☐",
    "0",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.temporary).toBe(true);
  editor.moveHistory(takeEditorRedoStep);
  const output = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const reopened = await importDocxToEditorDocument(output);
  expect(getDocumentParagraphs(reopened)[0]!.sdtWrappers).toBeUndefined();
  expect(
    getDocumentParagraphs(reopened).map(getParagraphText).slice(0, 2),
  ).toEqual(["☒", "1"]);
  const protectedDocument = await attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
  protectedDocument.settings = {
    ...protectedDocument.settings,
    documentProtection: {
      edit: "forms",
      enforcement: true,
      sourceXml: "<w:documentProtection/>",
    },
  };
  const protectedEditor = createTransactions(protectedDocument);
  const protectedId = protectedEditor.paragraphs()[0]!.sdtWrappers![0]!.groupId;
  protectedEditor.transact((state) =>
    setContentControlValue(state, protectedId, "1"),
  );
  expect(
    protectedEditor.paragraphs().map(getParagraphText).slice(0, 2),
  ).toEqual(["☒", "1"]);
  expect(protectedEditor.paragraphs()[0]!.sdtWrappers).toBeUndefined();
});

it("refreshes a date control from a text-mapped XML value", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w:date w:fullDate="2024-06-15T00:00:00Z"><w:dateFormat w:val="MM/dd/yyyy"/><w:lid w:val="en-US"/></w:date>',
    )
    .replaceAll(">Alice<", ">06/15/2024<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>06/15/2024</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  editor.select(1);
  editor.edit((state) => insertTextAtSelection(state, "02/28/2025"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "02/28/2025",
    "02/28/2025",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
    fullDate: "2025-02-28T00:00:00Z",
  });
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">02/28/2025<");
});

it("updates a bound date control and its XML date peer atomically", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w:date w:fullDate="2024-06-15T00:00:00Z"><w:dateFormat w:val="MM/dd/yyyy"/><w:lid w:val="en-US"/><w:storeMappedDataAs w:val="date"/></w:date>',
    )
    .replace(">Alice<", ">06/15/2024<")
    .replace(">Alice<", ">2024-06-15<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>2024-06-15</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  const id = editor.paragraphs()[0]!.sdtWrappers![0]!.groupId;
  editor.transact((state) => setContentControlValue(state, id, "2025-02-28"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "02/28/2025",
    "2025-02-28",
  ]);
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">2025-02-28<");
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "06/15/2024",
    "2024-06-15",
  ]);
  editor.moveHistory(takeEditorRedoStep);
  const beforeInvalid = editor.state();
  editor.transact((state) => setContentControlValue(state, id, "2025-02-30"));
  expect(editor.state()).toBe(beforeInvalid);
  const output = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const reopened = await importDocxToEditorDocument(output);
  expect(
    getDocumentParagraphs(reopened)[0]!.sdtWrappers![0]!.sdtPr.subtype,
  ).toMatchObject({ kind: "date", fullDate: "2025-02-28T00:00:00Z" });
});

it("edits a bound dropdown and its text peer as one undoable transaction", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w:dropDownList><w:listItem w:displayText="Brazil" w:value="BR"/><w:listItem w:displayText="Canada" w:value="CA"/><w:lastSelectedValue w:val="BR"/></w:dropDownList>',
    )
    .replace(">Alice<", ">Brazil<")
    .replace(">Alice<", ">BR<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>BR</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const original = await attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
  const editor = createTransactions(original);
  const id = editor.paragraphs()[0]!.sdtWrappers![0]!.groupId;
  editor.transact((state) => setContentControlValue(state, id, "CA"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Canada",
    "CA",
  ]);
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">CA<");
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Brazil",
    "BR",
  ]);
  editor.moveHistory(takeEditorRedoStep);
  const output = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const reopened = await importDocxToEditorDocument(output);
  const wrapper = getDocumentParagraphs(reopened)[0]!.sdtWrappers![0]!;
  expect(wrapper.sdtPr.subtype).toMatchObject({
    kind: "dropDownList",
    lastSelectedValue: "CA",
  });
  expect(
    getDocumentParagraphs(reopened).map(getParagraphText).slice(0, 2),
  ).toEqual(["Canada", "CA"]);
  editor.select(1);
  editor.edit((state) => insertTextAtSelection(state, "BR"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Brazil",
    "BR",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.subtype).toMatchObject({
    lastSelectedValue: "BR",
  });
  editor.select(1);
  editor.edit((state) => insertTextAtSelection(state, "invalid"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Brazil",
    "BR",
  ]);
  expect(editor.reports).toContain("sdt-binding-value");
});

it("refreshes a bound dropdown placeholder on import and tracks later peer changes", async () => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w:showingPlcHdr/><w:dropDownList><w:listItem w:displayText="Brazil" w:value="BR"/><w:listItem w:displayText="Canada" w:value="CA"/></w:dropDownList>',
    )
    .replace(">Alice<", ">Choose an item<")
    .replace(">Alice<", ">BR<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>BR</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const editor = createTransactions(
    await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    ),
  );
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Brazil",
    "BR",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.showingPlcHdr).toBe(
    false,
  );
  editor.select(1);
  editor.edit((state) => insertTextAtSelection(state, "CA"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Canada",
    "CA",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr).toMatchObject({
    showingPlcHdr: false,
    subtype: { lastSelectedValue: "CA" },
  });
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Brazil",
    "BR",
  ]);
  expect(editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.showingPlcHdr).toBe(
    false,
  );
});

it.each([
  ["sdtLocked", true],
  ["contentLocked", false],
])("applies checkbox edits according to %s", async (lock, allowed) => {
  const zip = await JSZip.loadAsync(await buildBoundDocx({ peer: true, lock }));
  const xml = (await zip.file("word/document.xml")!.async("string"))
    .replace(
      "<w:text/>",
      '<w14:checkbox xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w14:checked w14:val="0"/></w14:checkbox>',
    )
    .replace(">Alice<", ">☐<")
    .replace(">Alice<", ">0<");
  zip.file("word/document.xml", xml);
  zip.file(
    itemPath,
    '<customer xmlns="urn:customer"><name>0</name></customer>',
  );
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const document = await attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
  const editor = createTransactions(document);
  const id = editor.paragraphs()[0]!.sdtWrappers![0]!.groupId;
  editor.transact((state) => setContentControlValue(state, id, "1"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual(
    allowed ? ["☒", "1"] : ["☐", "0"],
  );
  expect(editor.history().undoStack).toHaveLength(allowed ? 1 : 0);
  if (allowed) {
    expect(
      editor.paragraphs()[0]!.sdtWrappers![0]!.sdtPr.subtype,
    ).toMatchObject({ checked: true });
    editor.moveHistory(takeEditorUndoStep);
    expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
      "☐",
      "0",
    ]);
  }
});

function updateBodyText(
  document: EditorDocument,
  text: string,
): EditorDocument {
  const section = document.sections![0]!;
  const first = section.blocks[0] as EditorParagraphNode;
  return {
    ...document,
    sections: [
      {
        ...section,
        blocks: [
          { ...first, runs: [{ ...first.runs[0]!, text }] },
          ...section.blocks.slice(1),
        ],
      },
    ],
  };
}

it("updates both aliases and the backing store atomically through body edits, table paste, undo, redo and DOCX round-trip", async () => {
  const original = await openBoundDocument({ peer: true });
  const editor = createTransactions(original);
  const values = () => editor.paragraphs().map(getParagraphText);
  const store = () =>
    editor.state().document.sourcePackage!.parts[itemPath]!.data;
  expect(values()).toEqual(["Alice", "Alice", "Outside controls"]);
  editor.select(0);
  editor.edit((state) => insertTextAtSelection(state, "Bob"));
  expect(values()).toEqual(["Bob", "Bob", "Outside controls"]);
  expect(store()).toContain(">Bob<");
  expect(original.sourcePackage!.parts[itemPath]!.data).toContain(">Alice<");
  expect(
    editor.state().document.sourcePackage!.parts["customXml/itemProps1.xml"],
  ).toBe(original.sourcePackage!.parts["customXml/itemProps1.xml"]);

  editor.select(1);
  editor.edit((state) =>
    insertClipboardParagraphsAtSelection(state, [
      { runs: [{ text: "Carla & Company" }] },
    ]),
  );
  expect(values()).toEqual([
    "Carla & Company",
    "Carla & Company",
    "Outside controls",
  ]);
  expect(store()).toContain(">Carla &amp; Company<");
  editor.moveHistory(takeEditorUndoStep);
  expect(values().slice(0, 2)).toEqual(["Bob", "Bob"]);
  expect(store()).toContain(">Bob<");
  editor.moveHistory(takeEditorRedoStep);
  expect(values().slice(0, 2)).toEqual(["Carla & Company", "Carla & Company"]);
  expect(store()).toContain(">Carla &amp; Company<");
  const editedDocx = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const editedDocument = await attachDocxSourcePackage(
    await importDocxToEditorDocument(editedDocx),
    editedDocx,
  );
  expect(getDocumentParagraphs(editedDocument).map(getParagraphText)).toEqual(
    values(),
  );
  expect(editedDocument.sourcePackage!.parts[itemPath]!.data).toBe(store());

  editor.select(1);
  editor.edit(deleteBackward);
  expect(values().slice(0, 2)).toEqual(["", ""]);
  const cleared = await exportEditorDocumentToDocxPreservingSource(
    editor.state().document,
  );
  const reimported = await attachDocxSourcePackage(
    await importDocxToEditorDocument(cleared),
    cleared,
  );
  expect(
    getDocumentParagraphs(reimported)[1]!.runs[0]!.sdtWrappers?.[0]?.sdtPr.tag,
  ).toBe("customer-table");
  expect(getDocumentParagraphs(reimported).map(getParagraphText)).toEqual([
    "",
    "",
    "Outside controls",
  ]);
  const reopened = createTransactions(reimported);
  reopened.select(1);
  reopened.edit((state) => insertTextAtSelection(state, "Rita"));
  expect(reopened.paragraphs().map(getParagraphText)).toEqual([
    "Rita",
    "Rita",
    "Outside controls",
  ]);
  expect(
    reopened.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">Rita<");
  expect(editor.reports).toEqual([]);
  expect(reopened.reports).toEqual([]);
});

it("synchronizes direct core text edits with bound peers and the source store", async () => {
  const document = await openBoundDocument({ peer: true });
  const state = createEditorStateFromDocument(document);
  const paragraph = getDocumentParagraphs(state.document)[0]!;
  const selected = {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(
        paragraph,
        getParagraphText(paragraph).length,
      ),
    },
  };
  const next = insertTextAtSelection(selected, "Direct");
  expect(
    getDocumentParagraphs(next.document).map(getParagraphText).slice(0, 2),
  ).toEqual(["Direct", "Direct"]);
  expect(next.document.sourcePackage!.parts[itemPath]!.data).toContain(
    ">Direct<",
  );
  expect(document.sourcePackage!.parts[itemPath]!.data).toContain(">Alice<");
});

it("updates bound fields in a protected form but rejects edits outside them", async () => {
  const document = await openBoundDocument({ peer: true });
  const protectedDocument = {
    ...document,
    settings: {
      ...document.settings,
      documentProtection: {
        edit: "forms",
        enforcement: true,
        sourceXml: '<w:documentProtection w:edit="forms" w:enforcement="1"/>',
      },
    },
  };
  const editor = createTransactions(protectedDocument);
  editor.select(0);
  editor.edit((state) => insertTextAtSelection(state, "Filled"));
  expect(editor.reports).toEqual([]);
  expect(editor.paragraphs().map(getParagraphText)).toEqual([
    "Filled",
    "Filled",
    "Outside controls",
  ]);
  expect(
    editor.state().document.sourcePackage!.parts[itemPath]!.data,
  ).toContain(">Filled<");
  editor.select(2);
  editor.edit((state) => insertTextAtSelection(state, "Rejected"));
  expect(editor.paragraphs().map(getParagraphText)).toEqual([
    "Filled",
    "Filled",
    "Outside controls",
  ]);
});

it("blocks locked content through text input, deletion, paste, API updates and automatic refresh", async () => {
  const editor = createTransactions(
    await openBoundDocument({ peer: true, lock: "sdtContentLocked" }),
  );
  editor.select(0);
  editor.edit((state) => insertTextAtSelection(state, "Disallowed"));
  editor.edit(deleteBackward);
  editor.edit((state) =>
    insertClipboardParagraphsAtSelection(state, [
      { runs: [{ text: "Disallowed" }] },
    ]),
  );
  editor.update((document) => updateBodyText(document, "Disallowed"));
  editor.select(1);
  editor.edit((state) =>
    insertTextAtSelection(state, "Would change locked peer"),
  );
  expect(editor.paragraphs().map(getParagraphText)).toEqual([
    "Alice",
    "Alice",
    "Outside controls",
  ]);
  expect(editor.history().undoStack).toHaveLength(0);
  // Direct core commands reject locked edits before the transaction layer;
  // the API mutation and peer refresh still report their rejected changes.
  expect(editor.reports).toEqual(Array(2).fill("sdt-locked"));
  editor.select(2);
  editor.edit((state) => insertTextAtSelection(state, "Allowed"));
  expect(editor.paragraphs().map(getParagraphText)).toEqual([
    "Alice",
    "Alice",
    "Allowed",
  ]);
});

it("blocks locked block controls in direct core text and paste commands", async () => {
  const document = await openBoundDocument({ lock: "contentLocked" });
  const state = createEditorStateFromDocument(document);
  const paragraph = getDocumentParagraphs(state.document)[0]!;
  const anchor = paragraphOffsetToPosition(paragraph, 0);
  const focus = paragraphOffsetToPosition(
    paragraph,
    getParagraphText(paragraph).length,
  );
  const selected = { ...state, selection: { anchor, focus } };
  expect(insertTextAtSelection(selected, "Changed")).toBe(selected);
  expect(deleteBackward(selected)).toBe(selected);
  expect(toggleTextStyle(selected, "bold")).toBe(selected);
  expect(splitBlockAtSelection(selected)).toBe(selected);
  expect(
    insertClipboardParagraphsAtSelection(selected, [
      { runs: [{ text: "Changed" }] },
    ]),
  ).toBe(selected);
});

it("permits editing content of sdtLocked while rejecting removal of its wrapper", async () => {
  const editor = createTransactions(
    await openBoundDocument({ peer: true, lock: "sdtLocked" }),
  );
  editor.update((document) => updateBodyText(document, "Allowed"));
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Allowed",
    "Allowed",
  ]);
  editor.update((document) => {
    const section = document.sections![0]!;
    return {
      ...document,
      sections: [{ ...section, blocks: section.blocks.slice(1) }],
    };
  });
  expect(editor.reports).toEqual(["sdt-locked"]);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Allowed",
    "Allowed",
  ]);
});

it("reports unresolved bindings and preserves XPath and custom XML through editing and export", async () => {
  const document = await openBoundDocument({ xpath: "//c:name" });
  expect(document.sourcePackage!.diagnostics).toContainEqual(
    expect.objectContaining({ code: "sdt-binding-unresolved" }),
  );
  const editor = createTransactions(document);
  editor.select(0);
  editor.edit((state) => insertTextAtSelection(state, "Ignored"));
  expect(editor.reports).toEqual(["sdt-binding-unresolved"]);
  const output = await JSZip.loadAsync(
    await exportEditorDocumentToDocxPreservingSource(editor.state().document),
  );
  expect(await output.file(itemPath)!.async("string")).toBe(
    document.sourcePackage!.parts[itemPath]!.data,
  );
  expect(await output.file("word/document.xml")!.async("string")).toContain(
    'w:xpath="//c:name"',
  );
});

it("keeps the original store bytes when Word's displayed text is stale and no control changed", async () => {
  const fallback = await importDocxInWorker(
    await buildBoundDocx({ peer: true, cached: "Stale" }),
  );
  expect(
    getDocumentParagraphs(fallback).map(getParagraphText).slice(0, 2),
  ).toEqual(["Alice", "Alice"]);
  const document = await openBoundDocument({ peer: true, cached: "Stale" });
  expect(
    getDocumentParagraphs(document).map(getParagraphText).slice(0, 2),
  ).toEqual(["Alice", "Alice"]);
  const refreshed = await JSZip.loadAsync(
    await exportEditorDocumentToDocxPreservingSource(document),
  );
  expect(
    await refreshed.file("word/document.xml")!.async("string"),
  ).not.toContain(">Stale<");
  expect(await refreshed.file(itemPath)!.async("string")).toBe(
    document.sourcePackage!.parts[itemPath]!.data,
  );
  const editor = createTransactions(document);
  editor.select(2);
  editor.edit((state) =>
    insertTextAtSelection(state, "Only outside text changed"),
  );
  const output = await JSZip.loadAsync(
    await exportEditorDocumentToDocxPreservingSource(editor.state().document),
  );
  expect(await output.file(itemPath)!.async("string")).toBe(
    document.sourcePackage!.parts[itemPath]!.data,
  );
});

it("refreshes both controls when an API transaction changes their XML store", async () => {
  const editor = createTransactions(await openBoundDocument({ peer: true }));
  editor.update((document) => {
    const source = document.sourcePackage!;
    const part = source.parts[itemPath]!;
    return {
      ...document,
      sourcePackage: {
        ...source,
        parts: {
          ...source.parts,
          [itemPath]: {
            ...part,
            data: part.data.replace("Alice", "Updated in XML"),
          },
        },
      },
    };
  });
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Updated in XML",
    "Updated in XML",
  ]);
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Alice",
    "Alice",
  ]);
});

it("resolves divergent alias edits by document order when the policy opts in", async () => {
  const original = await openBoundDocument({ peer: true });
  const document: EditorDocument = {
    ...original,
    settings: {
      ...original.settings,
      contentControlBindingPolicy: "document-order",
    },
  };
  const editor = createTransactions(document);
  editor.update((state) => {
    const next = updateBodyText(state, "Updated in body");
    const section = next.sections![0]!;
    const table = section.blocks[1]!;
    if (table.type !== "table") throw new Error("Expected a table");
    const row = table.rows[0]!;
    const cell = row.cells[0]!;
    const paragraph = cell.blocks[0] as EditorParagraphNode;
    return {
      ...next,
      sections: [
        {
          ...section,
          blocks: [
            section.blocks[0]!,
            {
              ...table,
              rows: [
                {
                  ...row,
                  cells: [
                    {
                      ...cell,
                      blocks: [
                        {
                          ...paragraph,
                          runs: [
                            { ...paragraph.runs[0]!, text: "Updated in table" },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            ...section.blocks.slice(2),
          ],
        },
      ],
    };
  });
  expect(editor.reports).toEqual([]);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Updated in body",
    "Updated in body",
  ]);
  editor.moveHistory(takeEditorUndoStep);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Alice",
    "Alice",
  ]);
});

it("rejects divergent edits to a shared binding as one transaction", async () => {
  const original = await openBoundDocument({ peer: true });
  const editor = createTransactions(original);
  editor.update((document) => {
    const next = updateBodyText(document, "Updated in body");
    const section = next.sections![0]!;
    const table = section.blocks[1]!;
    if (table.type !== "table") throw new Error("Expected a table");
    const row = table.rows[0]!;
    const cell = row.cells[0]!;
    const paragraph = cell.blocks[0] as EditorParagraphNode;
    return {
      ...next,
      sections: [
        {
          ...section,
          blocks: [
            section.blocks[0]!,
            {
              ...table,
              rows: [
                {
                  ...row,
                  cells: [
                    {
                      ...cell,
                      blocks: [
                        {
                          ...paragraph,
                          runs: [
                            { ...paragraph.runs[0]!, text: "Updated in table" },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            ...section.blocks.slice(2),
          ],
        },
      ],
    };
  });
  expect(editor.reports).toEqual(["sdt-binding-conflict"]);
  expect(editor.paragraphs().map(getParagraphText).slice(0, 2)).toEqual([
    "Alice",
    "Alice",
  ]);
  expect(editor.history().undoStack).toHaveLength(0);
});
