import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getSectionLineNumberMode,
  setSectionLineNumbering,
} from "@/core/commands/pageSetup.js";
import { getActiveSectionIndex } from "@/core/model.js";

function buildState() {
  return createEditorStateFromDocument(
    createEditorDocument([createEditorParagraphFromRuns([{ text: "hello" }])]),
  );
}

const lineNumbering = (state: ReturnType<typeof buildState>) =>
  state.document.sections?.[getActiveSectionIndex(state)]?.lineNumbering;

describe("section line numbering command", () => {
  it("starts with no numbering", () => {
    expect(getSectionLineNumberMode(buildState())).toBe("none");
  });

  it("maps each mode to w:lnNumType restart values", () => {
    const base = buildState();
    expect(lineNumbering(setSectionLineNumbering(base, "continuous"))?.restart).toBe(
      "continuous",
    );
    expect(lineNumbering(setSectionLineNumbering(base, "restartPage"))?.restart).toBe(
      "newPage",
    );
    expect(
      lineNumbering(setSectionLineNumbering(base, "restartSection"))?.restart,
    ).toBe("newSection");
  });

  it("round-trips the mode and removes numbering with none", () => {
    const on = setSectionLineNumbering(buildState(), "restartSection");
    expect(getSectionLineNumberMode(on)).toBe("restartSection");
    const off = setSectionLineNumbering(on, "none");
    expect(getSectionLineNumberMode(off)).toBe("none");
    expect(lineNumbering(off)).toBeUndefined();
  });

  it("keeps countBy and start when only the restart mode changes", () => {
    const on = setSectionLineNumbering(buildState(), "continuous");
    const section = on.document.sections![0]!;
    section.lineNumbering = { ...section.lineNumbering!, countBy: 5, start: 2 };
    const changed = setSectionLineNumbering(on, "restartPage");
    expect(lineNumbering(changed)).toMatchObject({
      countBy: 5,
      start: 2,
      restart: "newPage",
    });
  });

  it("returns the same state when the mode is already set", () => {
    const on = setSectionLineNumbering(buildState(), "continuous");
    expect(setSectionLineNumbering(on, "continuous")).toBe(on);
  });
});
