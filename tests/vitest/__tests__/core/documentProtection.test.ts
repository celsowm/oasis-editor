import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import {
  isDocumentReadOnly,
  isDocumentTextLocked,
  isTrackChangesEnforced,
  UNENFORCED_PROTECTION_MODES,
} from "@/core/document/documentProtection.js";
import { toggleTrackChanges } from "@/core/commands/history.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { deleteBackward } from "@/core/commands/textDeletion.js";
import { toggleTextStyle } from "@/core/commands/textFormatting.js";

function protectedState(edit: string, enforcement = true) {
  const document = createEditorDocument([createEditorParagraph("Body")]);
  document.settings = {
    documentProtection: { edit, enforcement, sourceXml: "" },
  };
  const state = createEditorStateFromDocument(document);
  const paragraph = document.sections![0]!.blocks[0] as ReturnType<
    typeof createEditorParagraph
  >;
  const position = paragraphOffsetToPosition(paragraph, 2);
  return {
    ...state,
    selection: { anchor: position, focus: position },
  };
}

describe("document protection enforcement (OX-024 slice A)", () => {
  it("blocks body edits in enforced comments mode like read-only mode", () => {
    for (const edit of ["comments", "readOnly"]) {
      const state = protectedState(edit);
      expect(isDocumentTextLocked(state)).toBe(true);
      expect(insertTextAtSelection(state, "X")).toBe(state);
      expect(deleteBackward(state)).toBe(state);
      expect(toggleTextStyle(state, "bold")).toBe(state);
    }
  });

  it("does not treat unenforced or forms protection as a text lock", () => {
    expect(isDocumentReadOnly(protectedState("readOnly", false))).toBe(false);
    expect(isDocumentTextLocked(protectedState("readOnly", false))).toBe(false);
    expect(isDocumentTextLocked(protectedState("forms"))).toBe(false);
    expect(isDocumentTextLocked(protectedState("trackedChanges"))).toBe(false);
    expect(UNENFORCED_PROTECTION_MODES).toEqual([]);
  });

  it("forces tracked changes on and prevents disabling tracking in trackedChanges mode", () => {
    const state = protectedState("trackedChanges");
    expect(isTrackChangesEnforced(state)).toBe(true);
    expect(state.trackChangesEnabled).toBe(true);
    expect(toggleTrackChanges(state)).toBe(state);
    const inserted = insertTextAtSelection(state, "X");
    const paragraph = inserted.document.sections![0]!.blocks[0] as ReturnType<
      typeof createEditorParagraph
    >;
    expect(
      paragraph.runs.some((run) => run.text === "X" && run.revision?.type === "insert"),
    ).toBe(true);
    expect(
      isTrackChangesEnforced(protectedState("trackedChanges", false)),
    ).toBe(false);
  });
});
