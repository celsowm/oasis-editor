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
  canSetActiveTableAltText,
  setActiveTableAltText,
} from "@/core/commands/table.js";
import {
  getDocumentSectionsCanonical,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";

function fixture(): EditorState {
  const p = createEditorParagraph("a");
  const table = createEditorTable([
    createEditorTableRow([createEditorTableCell([p])]),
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

const styleOf = (state: EditorState) =>
  (
    getDocumentSectionsCanonical(state.document)[0]!
      .blocks[0] as EditorTableNode
  ).style;

describe("table alt text", () => {
  it("is available only inside a table", () => {
    expect(canSetActiveTableAltText(fixture())).toBe(true);
    const outside = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("x")]),
    );
    expect(canSetActiveTableAltText(outside)).toBe(false);
    expect(setActiveTableAltText(outside, { title: "t" })).toBe(outside);
  });

  it("sets title and description independently", () => {
    const a = setActiveTableAltText(fixture(), { title: "Sales" });
    expect(styleOf(a)).toMatchObject({ altTitle: "Sales" });
    const b = setActiveTableAltText(a, { description: "By region" });
    expect(styleOf(b)).toMatchObject({
      altTitle: "Sales",
      altDescription: "By region",
    });
  });

  it("clears with null or whitespace and leaves no residue", () => {
    const set = setActiveTableAltText(fixture(), {
      title: "T",
      description: "D",
    });
    const cleared = setActiveTableAltText(set, {
      title: null,
      description: "   ",
    });
    expect(styleOf(cleared)).toBeUndefined();
  });

  it("is a no-op when nothing changes", () => {
    const set = setActiveTableAltText(fixture(), { title: "T" });
    expect(setActiveTableAltText(set, { title: "T" })).toBe(set);
    expect(setActiveTableAltText(set, {})).toBe(set);
  });

  it("records a property revision under track changes", () => {
    const tracked = { ...fixture(), trackChangesEnabled: true } as EditorState;
    const next = setActiveTableAltText(tracked, { title: "T" });
    expect(styleOf(next)?.revision?.type).toBe("property");
  });
});
