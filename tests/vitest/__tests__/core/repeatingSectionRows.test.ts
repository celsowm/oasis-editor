import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import type { EditorParagraphNode, EditorTableNode } from "@/core/model.js";
import { mutateRepeatingSectionRow } from "@/core/document/repeatingSectionRows.js";
import { applyContentControlTransaction } from "@/core/document/contentControlTransactions.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { buildEssentialsFields } from "@/ui/app/essentials/fields.js";
import type { CreateEditorEssentialsPluginOptions } from "@/ui/app/essentials/types.js";
import { buildFieldsCommands } from "@/plugins/internal/essentialsCommandGroups/fields.js";
import { createActionCommandBuilder } from "@/plugins/internal/essentialsCommandBuilders.js";
import { CommandRegistry } from "@/core/commands/CommandRegistry.js";
import {
  applyEditorHistoryTransaction,
  createEmptyEditorHistoryState,
  takeEditorUndoStep,
  takeEditorRedoStep,
} from "@/ui/editorHistory.js";
import type { EditorState } from "@/core/model.js";

async function fixture(bound = false, nested = false) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w:body><w:p><w:r><w:t>outside</w:t></w:r></w:p><w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:sdt><w:sdtPr><w15:repeatingSection/></w:sdtPr><w:sdtContent>${["A", "B"].map((text) => `<w:sdt><w:sdtPr><w15:repeatingSectionItem/></w:sdtPr><w:sdtContent><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc></w:tr></w:sdtContent></w:sdt>`).join("")}</w:sdtContent></w:sdt></w:tbl><w:sectPr/></w:body></w:document>`,
  );
  if (bound) {
    const xml = await zip.file("word/document.xml")!.async("string");
    let updatedXml = xml.replace(
      "<w15:repeatingSection/>",
      `<w:dataBinding w:storeItemID="{STORE-1}" w:prefixMappings="xmlns:r='urn:rows'" w:xpath="/r:rows/r:row"/><w15:repeatingSection/>`,
    );
    if (nested) {
      for (const [index, value] of ["A", "B"].entries()) {
        updatedXml = updatedXml.replace(
          `<w:r><w:t>${value}</w:t></w:r>`,
          `<w:sdt><w:sdtPr><w:dataBinding w:storeItemID="{STORE-1}" w:prefixMappings="xmlns:r='urn:rows'" w:xpath="/r:rows/r:row[${index + 1}]/r:name"/><w:text/></w:sdtPr><w:sdtContent><w:r><w:t>${value}</w:t></w:r></w:sdtContent></w:sdt>`,
        );
      }
    }
    zip.file("word/document.xml", updatedXml);
    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/></Types>',
    );
    zip.file(
      "_rels/.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    zip.file(
      "word/_rels/document.xml.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/></Relationships>',
    );
    zip.file(
      "customXml/item1.xml",
      '<rows xmlns="urn:rows"><row><name>A</name></row><row><name>B</name></row></rows>',
    );
    zip.file(
      "customXml/itemProps1.xml",
      '<ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{STORE-1}"/>',
    );
    zip.file(
      "customXml/_rels/item1.xml.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>',
    );
  }
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const document = await importDocxToEditorDocument(input);
  if (bound) await attachDocxSourcePackage(document, input);
  return createEditorStateFromDocument(document);
}

function table(state: Awaited<ReturnType<typeof fixture>>): EditorTableNode {
  return state.document.sections![0]!.blocks[1] as EditorTableNode;
}
function values(node: EditorTableNode): string[] {
  return node.rows.map(
    (row) => (row.cells[0]!.blocks[0] as EditorParagraphNode).runs[0]!.text,
  );
}

describe("unbound repeating table rows", () => {
  it("reindexes bound controls inside inserted and moved rows", async () => {
    const initial = await fixture(true, true);
    const row = table(initial).rows[0]!;
    const section = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSection",
    )!.groupId;
    const first = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const inserted = mutateRepeatingSectionRow(
      initial,
      section,
      first,
      "insertAfter",
    );
    expect(values(table(inserted))).toEqual(["A", "A", "B"]);
    const xpaths = (state: EditorState) =>
      table(state).rows.map(
        (item) =>
          (item.cells[0]!.blocks[0] as EditorParagraphNode).runs[0]!
            .sdtWrappers![0]!.sdtPr.dataBinding!.xpath,
      );
    expect(xpaths(inserted)).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
      "/r:rows/r:row[3]/r:name",
    ]);
    const cloneId = table(inserted).rows[1]!.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const moved = mutateRepeatingSectionRow(
      inserted,
      section,
      cloneId,
      "moveDown",
    );
    expect(values(table(moved))).toEqual(["A", "B", "A"]);
    expect(xpaths(moved)).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
      "/r:rows/r:row[3]/r:name",
    ]);
    const removed = mutateRepeatingSectionRow(
      moved,
      section,
      cloneId,
      "remove",
    );
    expect(values(table(removed))).toEqual(["A", "B"]);
    expect(xpaths(removed)).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
    ]);
    expect(
      removed.document.sourcePackage!.parts["customXml/item1.xml"]!.data.match(
        /<row>/g,
      ),
    ).toHaveLength(2);
    expect(applyContentControlTransaction(moved, removed, () => {})).toBe(
      removed,
    );
    const removedHistory = applyEditorHistoryTransaction(
      createEmptyEditorHistoryState(),
      moved,
      removed,
    );
    expect(
      values(table(takeEditorUndoStep(removedHistory, removed)!.nextState)),
    ).toEqual(["A", "B", "A"]);
    const removedFirst = mutateRepeatingSectionRow(
      moved,
      section,
      first,
      "remove",
    );
    expect(values(table(removedFirst))).toEqual(["B", "A"]);
    expect(xpaths(removedFirst)).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
    ]);
    const removedOutput = await exportEditorDocumentToDocxPreservingSource(
      removedFirst.document,
    );
    const removedReopened = await importDocxToEditorDocument(removedOutput);
    expect(
      values(removedReopened.sections![0]!.blocks[1] as EditorTableNode),
    ).toEqual(["B", "A"]);
    expect(xpaths(createEditorStateFromDocument(removedReopened))).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
    ]);
    const output = await exportEditorDocumentToDocxPreservingSource(
      moved.document,
    );
    const reopened = await importDocxToEditorDocument(output);
    expect(values(reopened.sections![0]!.blocks[1] as EditorTableNode)).toEqual(
      ["A", "B", "A"],
    );
    expect(xpaths(createEditorStateFromDocument(reopened))).toEqual([
      "/r:rows/r:row[1]/r:name",
      "/r:rows/r:row[2]/r:name",
      "/r:rows/r:row[3]/r:name",
    ]);
  });

  it("mutates data rows and document rows together and round-trips the package", async () => {
    const initial = await fixture(true);
    expect(
      initial.document.sourcePackage!.diagnostics?.some(
        (item) => item.code === "sdt-binding-unresolved",
      ) ?? false,
    ).toBe(false);
    const row = table(initial).rows[0]!;
    const section = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSection",
    )!.groupId;
    const first = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const inserted = mutateRepeatingSectionRow(
      initial,
      section,
      first,
      "insertAfter",
    );
    expect(values(table(inserted))).toEqual(["A", "A", "B"]);
    expect(
      initial.document.sourcePackage!.parts["customXml/item1.xml"]!.data.match(
        /<row>/g,
      ),
    ).toHaveLength(2);
    expect(
      inserted.document.sourcePackage!.parts["customXml/item1.xml"]!.data.match(
        /<row>/g,
      ),
    ).toHaveLength(3);
    const insertedId = table(inserted).rows[1]!.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const moved = mutateRepeatingSectionRow(
      inserted,
      section,
      insertedId,
      "moveDown",
    );
    expect(values(table(moved))).toEqual(["A", "B", "A"]);
    expect(
      moved.document.sourcePackage!.parts["customXml/item1.xml"]!.data,
    ).toContain(
      "<name>A</name></row><row><name>B</name></row><row><name>A</name>",
    );
    const removed = mutateRepeatingSectionRow(
      moved,
      section,
      insertedId,
      "remove",
    );
    expect(values(table(removed))).toEqual(["A", "B"]);
    expect(
      removed.document.sourcePackage!.parts["customXml/item1.xml"]!.data.match(
        /<row>/g,
      ),
    ).toHaveLength(2);
    const history = applyEditorHistoryTransaction(
      createEmptyEditorHistoryState(),
      inserted,
      moved,
    );
    expect(
      takeEditorUndoStep(history, moved)!.nextState.document.sourcePackage!
        .parts["customXml/item1.xml"]!.data,
    ).toBe(inserted.document.sourcePackage!.parts["customXml/item1.xml"]!.data);
    const output = await exportEditorDocumentToDocxPreservingSource(
      moved.document,
    );
    const zip = await JSZip.loadAsync(output);
    expect(await zip.file("customXml/item1.xml")!.async("string")).toBe(
      moved.document.sourcePackage!.parts["customXml/item1.xml"]!.data,
    );
    const reimported = await importDocxToEditorDocument(output);
    expect(
      values(reimported.sections![0]!.blocks[1] as EditorTableNode),
    ).toEqual(["A", "B", "A"]);
  });

  it("dispatches through the public command and restores the row on undo and redo", async () => {
    let state = await fixture();
    let history = createEmptyEditorHistoryState();
    let readOnly = false;
    const row = table(state).rows[0]!;
    const sectionId = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSection",
    )!.groupId;
    const itemId = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const fields = buildEssentialsFields({
      state: () => state,
      isReadOnly: () => readOnly,
      resetTransactionGrouping: vi.fn(),
      clearPreferredColumn: vi.fn(),
      focusInput: vi.fn(),
      applyTransactionalState: (produce: (s: EditorState) => EditorState) => {
        const next = produce(state);
        if (next !== state) {
          history = applyEditorHistoryTransaction(history, state, next);
          state = next;
        }
      },
    } as unknown as CreateEditorEssentialsPluginOptions);
    const registry = new CommandRegistry();
    registry.register(
      "mutateRepeatingSectionRow",
      buildFieldsCommands({
        fields,
        actionCommand: createActionCommandBuilder(() => !readOnly),
      }).mutateRepeatingSectionRow!,
    );
    expect(
      registry.execute("mutateRepeatingSectionRow", {
        sectionId,
        itemId,
        operation: "invalid",
      }),
    ).toBe(false);
    expect(
      registry.execute("mutateRepeatingSectionRow", {
        sectionId,
        itemId,
        operation: "insertAfter",
      }),
    ).toBe(true);
    expect(values(table(state))).toEqual(["A", "A", "B"]);
    const undo = takeEditorUndoStep(history, state)!;
    expect(values(table(undo.nextState))).toEqual(["A", "B"]);
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    expect(values(table(redo.nextState))).toEqual(["A", "A", "B"]);
    readOnly = true;
    expect(() =>
      registry.execute("mutateRepeatingSectionRow", {
        sectionId,
        itemId,
        operation: "insertAfter",
      }),
    ).toThrow("Command disabled");
  });

  it("refuses data-bound and insertion-protected sections", async () => {
    const state = await fixture();
    const row = table(state).rows[0]!;
    const section = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSection",
    )!;
    const item = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!;
    section.sdtPr.repeatingSectionProperties = {
      doNotAllowInsertDeleteSection: true,
    };
    expect(
      mutateRepeatingSectionRow(
        state,
        section.groupId,
        item.groupId,
        "insertAfter",
      ),
    ).toBe(state);
    expect(
      mutateRepeatingSectionRow(state, section.groupId, item.groupId, "remove"),
    ).toBe(state);
    delete section.sdtPr.repeatingSectionProperties;
    section.sdtPr.dataBinding = { storeItemID: "store", xpath: "/rows/row" };
    expect(
      mutateRepeatingSectionRow(
        state,
        section.groupId,
        item.groupId,
        "insertAfter",
      ),
    ).toBe(state);
  });

  it("inserts, reorders and removes items with distinct identities and survives DOCX round-trip", async () => {
    const initial = await fixture();
    const row = table(initial).rows[0]!;
    const section = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSection",
    )!.groupId;
    const first = row.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    const inserted = mutateRepeatingSectionRow(
      initial,
      section,
      first,
      "insertAfter",
    );
    expect(values(table(inserted))).toEqual(["A", "A", "B"]);
    const cloned = table(inserted).rows[1]!;
    const cloneItem = cloned.sdtWrappers!.find(
      (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
    )!.groupId;
    expect(cloneItem).not.toBe(first);
    expect(cloned.id).not.toBe(row.id);
    expect(cloned.cells[0]!.id).not.toBe(row.cells[0]!.id);
    const moved = mutateRepeatingSectionRow(
      inserted,
      section,
      cloneItem,
      "moveDown",
    );
    expect(values(table(moved))).toEqual(["A", "B", "A"]);
    expect(table(moved).rows[2]!.id).toBe(cloned.id);
    const removed = mutateRepeatingSectionRow(
      moved,
      section,
      cloneItem,
      "remove",
    );
    expect(values(table(removed))).toEqual(["A", "B"]);
    const output = await exportEditorDocumentToDocx(inserted.document);
    const reopened = await importDocxToEditorDocument(output);
    expect(values(reopened.sections![0]!.blocks[1] as EditorTableNode)).toEqual(
      ["A", "A", "B"],
    );
    expect(
      (reopened.sections![0]!.blocks[1] as EditorTableNode).rows.map(
        (item) =>
          item.sdtWrappers!.find(
            (wrapper) => wrapper.sdtPr.subtype?.kind === "repeatingSectionItem",
          )!.groupId,
      ),
    ).toHaveLength(3);
  });
});
