import { describe, expect, it } from "vitest";
import {
  compileFieldInstruction,
  evaluateFieldInstruction,
} from "@/core/document/fieldEvaluation.js";
import { createEditorDocument } from "@/core/editorState.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { getDocumentSections, type EditorParagraphNode } from "@/core/model.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";

describe("HYPERLINK fields", () => {
  it("parses target, location, tooltip and \\n switches", () => {
    expect(
      compileFieldInstruction('HYPERLINK "https://example.com" \\o "Open"'),
    ).toEqual({
      type: "HYPERLINK",
      target: "https://example.com",
      tooltip: "Open",
    });
    expect(
      compileFieldInstruction('HYPERLINK \\l "Chapter1" \\n'),
    ).toEqual({ type: "HYPERLINK", location: "Chapter1" });
    expect(
      evaluateFieldInstruction(
        'HYPERLINK "https://example.com" \\o "Open"',
        {},
        "Example",
      ),
    ).toMatchObject({
      status: "resolved",
      text: "Example",
      link: "https://example.com",
      linkTooltip: "Open",
    });
    expect(compileFieldInstruction('HYPERLINK "x" \\o')).toBeUndefined();
    expect(compileFieldInstruction('HYPERLINK "x" \\z')).toBeUndefined();
  });

  it("applies resolved link and tooltip styles to a field result run", () => {
    const paragraph: EditorParagraphNode = {
      id: "p:hyperlink",
      type: "paragraph",
      runs: [
        { id: "b", kind: "fieldChar", text: "", fieldChar: { kind: "begin" } },
        {
          id: "i",
          kind: "fieldInstruction",
          text: "",
          fieldInstruction: ' HYPERLINK "https://example.com" \\o "Open" ',
        },
        { id: "s", kind: "fieldChar", text: "", fieldChar: { kind: "separate" } },
        { id: "r", kind: "text", text: "Example" },
        { id: "e", kind: "fieldChar", text: "", fieldChar: { kind: "end" } },
      ],
    };
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const refreshed = refreshBodyFieldCaches(state);
    expect(refreshed.status).toBe("updated");
    const resultRun = (
      getDocumentSections(refreshed.state.document)[0]!.blocks[0] as EditorParagraphNode
    ).runs.find((run) => run.id === "r")!;
    expect(resultRun.styles).toMatchObject({
      link: "https://example.com",
      linkTooltip: "Open",
    });
  });
});
