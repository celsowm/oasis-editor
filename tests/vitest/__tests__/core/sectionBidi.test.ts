import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorState } from "@/core/model.js";
import {
  getDocumentSections,
  getPageColumnRects,
} from "@/core/model.js";
import { getSectionBidi, setSectionBidi } from "@/core/commands/pageSetup.js";
import { setSectionColumns } from "@/core/commands/pageSetup.js";

function buildState(): EditorState {
  const paragraph = createEditorParagraphFromRuns([{ text: "hello" }]);
  return createEditorStateFromDocument(createEditorDocument([paragraph]));
}

describe("section right-to-left layout (layout.sectionRtl)", () => {
  it("defaults to undefined (off is the default)", () => {
    expect(getSectionBidi(buildState())).toBeUndefined();
  });

  it("sets the bidi flag on the active section", () => {
    const state = buildState();
    expect(getSectionBidi(setSectionBidi(state, true))).toBe(true);
  });

  it("treats false / null / undefined as clearing the flag", () => {
    const state = buildState();
    const on = setSectionBidi(state, true);
    expect(getSectionBidi(on)).toBe(true);
    expect(getSectionBidi(setSectionBidi(on, false))).toBeUndefined();
    expect(getSectionBidi(setSectionBidi(on, null))).toBeUndefined();
    expect(getSectionBidi(setSectionBidi(on, undefined))).toBeUndefined();
  });

  it("places the first newspaper column on the right in a bidi section", () => {
    const state = setSectionBidi(
      setSectionColumns(buildState(), { count: 2, space: 24 }),
      true,
    );
    const pageSettings = getDocumentSections(state.document)[0]!.pageSettings;
    expect(pageSettings.bidi).toBe(true);
    const rects = getPageColumnRects(pageSettings);
    expect(rects).toHaveLength(2);
    expect(rects[0]!.left).toBeGreaterThan(rects[1]!.left);
    expect(rects[0]!.width).toBe(rects[1]!.width);
    // Reading order still indexes column 0 first; only its geometry is mirrored.
    const leftContent = pageSettings.margins.left;
    const rightEdge = pageSettings.width - pageSettings.margins.right;
    expect(rects[0]!.left + rects[0]!.width).toBeCloseTo(rightEdge, 0);
    expect(rects[1]!.left).toBeCloseTo(leftContent, 0);
  });
});
