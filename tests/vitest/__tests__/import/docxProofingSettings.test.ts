import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { createEditorStateFromTexts } from "@/core/editorState.js";
import { toggleProofingVisibility } from "@/core/commands/proofingVisibility.js";
import { applyEditorHistoryTransaction, createEmptyEditorHistoryState, takeEditorUndoStep, takeEditorRedoStep } from "@/ui/editorHistory.js";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

describe("DOCX proofing visibility preferences", () => {
  it("toggles each setting independently and restores them through history and DOCX", async () => {
    const initial = createEditorStateFromTexts(["hello"]);
    const hidden = toggleProofingVisibility(initial, "spelling");
    const both = toggleProofingVisibility(hidden, "grammar");
    expect(both.document.settings).toMatchObject({ hideSpellingErrors: true, hideGrammaticalErrors: true });
    const history = applyEditorHistoryTransaction(createEmptyEditorHistoryState(), hidden, both);
    const undo = takeEditorUndoStep(history, both)!;
    expect(undo.nextState.document.settings?.hideSpellingErrors).toBe(true);
    expect(undo.nextState.document.settings?.hideGrammaticalErrors).toBeUndefined();
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    const output = await exportEditorDocumentToDocx(redo.nextState.document);
    const reopened = await importDocxInWorker(output);
    expect(reopened.settings).toMatchObject({ hideSpellingErrors: true, hideGrammaticalErrors: true });
    expect(toggleProofingVisibility(redo.nextState, "spelling").document.settings).toMatchObject({ hideSpellingErrors: false, hideGrammaticalErrors: true });
  });
  it.each([
    ["", true],
    [' w:val="1"', true],
    [' w:val="on"', true],
    [' w:val="0"', false],
    [' w:val="false"', false],
    [' w:val="off"', false],
  ])("parses on/off value %s", (value, expected) => {
    const settings = parseSettings(
      `<w:settings xmlns:w="${ns}"><w:hideSpellingErrors${value}/><w:hideGrammaticalErrors${value}/></w:settings>`,
    );
    expect(settings.hideSpellingErrors).toBe(expected);
    expect(settings.hideGrammaticalErrors).toBe(expected);
  });

  it("round-trips independent preferences and updates source-backed settings", async () => {
    const initial = createEditorStateFromTexts(["hello"]).document;
    const input = await exportEditorDocumentToDocx({
      ...initial,
      settings: { hideSpellingErrors: true, hideGrammaticalErrors: false },
    });
    const imported = await importDocxInWorker(input);
    expect(imported.settings).toMatchObject({
      hideSpellingErrors: true,
      hideGrammaticalErrors: false,
    });
    const changed = {
      ...imported,
      settings: {
        ...imported.settings,
        hideSpellingErrors: false,
        hideGrammaticalErrors: true,
      },
    };
    const output = await exportEditorDocumentToDocxPreservingSource(changed);
    const zip = await JSZip.loadAsync(output);
    const xml = await zip.file("word/settings.xml")!.async("string");
    expect(xml).toMatch(/<w:hideSpellingErrors\b[^>]*w:val="0"/);
    expect(xml).toMatch(/<w:hideGrammaticalErrors\b[^>]*w:val="1"/);
    const reopened = await importDocxInWorker(output);
    expect(reopened.settings).toMatchObject({
      hideSpellingErrors: false,
      hideGrammaticalErrors: true,
    });
  });
});
