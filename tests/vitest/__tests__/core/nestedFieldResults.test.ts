import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorParagraphNode } from "@/core/model.js";
import { buildFieldStoryGraph } from "@/core/document/fieldStoryGraph.js";
import { evaluateNestedFieldSpan } from "@/core/document/fieldEvaluation.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";

function nestedParagraph(): EditorParagraphNode {
  return {
    id: "p",
    type: "paragraph",
    runs: [
      { id: "ob", kind: "fieldChar", text: "", fieldChar: { kind: "begin" } },
      {
        id: "oi1",
        kind: "fieldInstruction",
        text: "",
        fieldInstruction: " IF ",
      },
      { id: "cb", kind: "fieldChar", text: "", fieldChar: { kind: "begin" } },
      {
        id: "ci",
        kind: "fieldInstruction",
        text: "",
        fieldInstruction: " PAGE ",
      },
      {
        id: "cs",
        kind: "fieldChar",
        text: "",
        fieldChar: { kind: "separate" },
      },
      { id: "cr", kind: "text", text: "1" },
      { id: "ce", kind: "fieldChar", text: "", fieldChar: { kind: "end" } },
      {
        id: "oi2",
        kind: "fieldInstruction",
        text: "",
        fieldInstruction: ' = 1 "yes" "no" ',
      },
      {
        id: "os",
        kind: "fieldChar",
        text: "",
        fieldChar: { kind: "separate" },
      },
      { id: "or", kind: "text", text: "cache" },
      { id: "oe", kind: "fieldChar", text: "", fieldChar: { kind: "end" } },
    ],
  };
}

describe("nested field results", () => {
  it("evaluates nested scalar field operands before the outer instruction", () => {
    const paragraph = nestedParagraph();
    const graph = buildFieldStoryGraph([paragraph]);
    expect(graph.diagnostics).toEqual([]);
    const outer = graph.spans[0]!;
    expect(outer.code.some((part) => part.kind === "nested")).toBe(true);
    expect(
      evaluateNestedFieldSpan(outer, graph, paragraph, { pageNumber: 1 }, "cache"),
    ).toMatchObject({ status: "resolved", text: "yes" });
    expect(
      evaluateNestedFieldSpan(outer, graph, paragraph, { pageNumber: 2 }, "cache"),
    ).toMatchObject({ status: "resolved", text: "no" });
  });

  it("refreshes a nested body field cache transactionally", () => {
    const paragraph = nestedParagraph();
    const state = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const refreshed = refreshBodyFieldCaches(state);
    expect(refreshed.status).toBe("updated");
    expect(refreshed.updatedFields).toBe(1);
    const resultRun = (
      refreshed.state.document.sections![0]!.blocks[0] as EditorParagraphNode
    ).runs.find((run) => run.id === "or");
    expect(resultRun?.text).toBe("yes");
    // Nested field cache is never rewritten.
    const childRun = (
      refreshed.state.document.sections![0]!.blocks[0] as EditorParagraphNode
    ).runs.find((run) => run.id === "cr");
    expect(childRun?.text).toBe("1");
  });
});
