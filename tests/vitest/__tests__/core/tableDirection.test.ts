import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTable,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  canSetActiveTableRtl,
  isActiveTableRtl,
  setActiveTableRtl,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";

function fixture(): EditorState {
  const p = createEditorParagraph("a");
  const table = createEditorTable([
    createEditorTableRow([
      createEditorTableCell([p]),
      createEditorTableCell([createEditorParagraph("b")]),
    ]),
  ]);
  const state = createEditorStateFromDocument(createEditorDocument([table]));
  return {
    ...state,
    selection: {
      anchor: { paragraphId: p.id, runId: "", offset: 0 },
      focus: { paragraphId: p.id, runId: "", offset: 0 },
    },
  };
}

const tableOf = (state: EditorState): EditorTableNode =>
  getDocumentSectionsCanonical(state.document)[0]!.blocks[0] as EditorTableNode;

describe("table direction (bidiVisual)", () => {
  it("is available only inside a table", () => {
    expect(canSetActiveTableRtl(fixture())).toBe(true);
    const outside = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("x")]),
    );
    expect(canSetActiveTableRtl(outside)).toBe(false);
    expect(setActiveTableRtl(outside)).toBe(outside);
  });

  it("toggles on and off, leaving no residue", () => {
    const on = setActiveTableRtl(fixture());
    expect(isActiveTableRtl(on)).toBe(true);
    expect(tableOf(on).style?.bidiVisual).toBe(true);
    const off = setActiveTableRtl(on);
    expect(isActiveTableRtl(off)).toBe(false);
    expect(tableOf(off).style?.bidiVisual).toBeUndefined();
  });

  it("honours an explicit value and is a no-op when already set", () => {
    const on = setActiveTableRtl(fixture(), true);
    expect(setActiveTableRtl(on, true)).toBe(on);
    const base = fixture();
    expect(setActiveTableRtl(base, false)).toBe(base);
  });

  it("records a property revision under track changes", () => {
    const tracked = { ...fixture(), trackChangesEnabled: true } as EditorState;
    const next = setActiveTableRtl(tracked, true);
    expect(tableOf(next).style?.revision?.type).toBe("property");
  });
});
