import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorStateFromDocument,
  createEditorStateFromTexts,
} from "@/core/editorState.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { toggleTrackChanges } from "@/core/commands/history.js";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  applyEditorHistoryTransaction,
  createEmptyEditorHistoryState,
  takeEditorUndoStep,
  takeEditorRedoStep,
} from "@/ui/editorHistory.js";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

describe("DOCX revision preferences", () => {
  it("keeps the editing mode and document preference together through undo and redo", () => {
    const before = createEditorStateFromTexts(["hello"]);
    const after = toggleTrackChanges(before);
    const history = applyEditorHistoryTransaction(
      createEmptyEditorHistoryState(),
      before,
      after,
    );
    const undo = takeEditorUndoStep(history, after)!;
    expect(undo.nextState.trackChangesEnabled).toBeFalsy();
    expect(undo.nextState.document.settings?.trackRevisions).toBeUndefined();
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    expect(redo.nextState.trackChangesEnabled).toBe(true);
    expect(redo.nextState.document.settings?.trackRevisions).toBe(true);
  });
  it.each([
    ["", true],
    [' w:val="1"', true],
    [' w:val="on"', true],
    [' w:val="0"', false],
    [' w:val="false"', false],
    [' w:val="off"', false],
  ])("reads on/off value %s", (value, expected) => {
    const settings = parseSettings(
      `<w:settings xmlns:w="${ns}"><w:trackRevisions${value}/><w:doNotTrackMoves${value}/></w:settings>`,
    );
    expect(settings.trackRevisions).toBe(expected);
    expect(settings.doNotTrackMoves).toBe(expected);
  });

  it("activates imported tracking, records edits, and saves a changed setting with source preservation", async () => {
    const initial = createEditorStateFromTexts(["hello"]);
    const input = await exportEditorDocumentToDocx({
      ...initial.document,
      settings: { trackRevisions: true, doNotTrackMoves: true },
    });
    const imported = await importDocxInWorker(input);
    let state = createEditorStateFromDocument(imported);
    expect(state.trackChangesEnabled).toBe(true);
    state = insertTextAtSelection(state, "X");
    expect(
      getDocumentParagraphs(state.document)[0]!.runs.some(
        (run) => run.text === "X" && run.revision?.type === "insert",
      ),
    ).toBe(true);
    state = toggleTrackChanges(state);
    expect(state.document.settings?.trackRevisions).toBe(false);
    const output = await exportEditorDocumentToDocxPreservingSource(
      state.document,
    );
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")!.async("string");
    expect(xml).toMatch(/<w:trackRevisions\b[^>]*w:val="0"/);
    expect(xml).toMatch(/<w:doNotTrackMoves\b[^>]*w:val="1"/);
    const reopened = await importDocxInWorker(output);
    expect(createEditorStateFromDocument(reopened).trackChangesEnabled).toBe(
      false,
    );
    expect(reopened.settings?.doNotTrackMoves).toBe(true);
    const untracked = insertTextAtSelection(
      createEditorStateFromDocument(reopened),
      "Y",
    );
    expect(
      getDocumentParagraphs(untracked.document)[0]!.runs.some(
        (run) => run.text.includes("Y") && !run.revision,
      ),
    ).toBe(true);
  });

  it("writes tracking when enabled in a new document", async () => {
    const state = toggleTrackChanges(createEditorStateFromTexts(["hello"]));
    const reopened = await importDocxInWorker(
      await exportEditorDocumentToDocx(state.document),
    );
    expect(createEditorStateFromDocument(reopened).trackChangesEnabled).toBe(
      true,
    );
  });
});
