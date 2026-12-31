import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type {
  EditorParagraphNode,
  EditorParagraphStyle,
} from "@/core/model.js";
import { getDocumentSections } from "@/core/model.js";
import { createDocumentFieldContext } from "@/core/document/fieldDocumentContext.js";
import { evaluateFieldInstruction } from "@/core/document/fieldEvaluation.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";

function numbered(
  text: string,
  level: number,
  levelText: string,
  format: "decimal" | "lowerLetter" = "decimal",
  instanceId = "list1",
): EditorParagraphNode {
  const p = createEditorParagraph(text);
  p.list = {
    kind: "ordered",
    level,
    levelText,
    format,
    instanceId,
  };
  return p;
}

function withField(
  paragraph: EditorParagraphNode,
  raw: string,
  cache = "STALE",
): EditorParagraphNode {
  paragraph.runs = [
    {
      id: `${paragraph.id}-b`,
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "begin" },
    },
    {
      id: `${paragraph.id}-i`,
      kind: "fieldInstruction",
      text: "",
      fieldInstruction: ` ${raw} `,
    },
    {
      id: `${paragraph.id}-s`,
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "separate" },
    },
    { id: `${paragraph.id}-r`, kind: "text", text: cache },
    {
      id: `${paragraph.id}-e`,
      kind: "fieldChar",
      text: "",
      fieldChar: { kind: "end" },
    },
  ];
  return paragraph;
}

function fixture() {
  const l0 = numbered("Definitions", 0, "%1.");
  const l1 = numbered("Defined terms", 1, "%1.%2");
  const target = numbered("Target text", 2, "(%3)", "lowerLetter");
  const targetId = target.id;
  const after = numbered("After target", 2, "(%3)", "lowerLetter");
  const beforeField = withField(
    createEditorParagraph("Before"),
    "REF Target \\p",
  );
  const afterField = withField(
    createEditorParagraph("After"),
    "REF Target \\p",
  );
  const nField = withField(createEditorParagraph("N"), "REF Target \\n");
  const wField = withField(createEditorParagraph("W"), "REF Target \\w \\h");
  const rField = withField(createEditorParagraph("R"), "REF Target \\r");
  beforeField.id = "p-before";
  afterField.id = "p-after";
  nField.id = "p-n";
  wField.id = "p-w";
  rField.id = "p-r";
  const doc = createEditorDocument([
    l0,
    l1,
    beforeField,
    target,
    afterField,
    nField,
    wField,
    rField,
    after,
  ]);
  doc.bookmarks = {
    order: ["bm"],
    items: {
      bm: {
        id: "bm",
        name: "Target",
        start: { paragraphId: targetId, offset: 0 },
        end: { paragraphId: targetId, offset: 6 },
      },
    },
  };
  return {
    doc,
    targetId,
    beforeField,
    afterField,
    nField,
    wField,
    rField,
  };
}

describe("REF bookmark switches", () => {
  it("resolves paragraph-number switches and hyperlinks from list context", () => {
    const { doc, targetId } = fixture();
    const ctx = createDocumentFieldContext(doc);
    const fromNone = ctx.forPosition("p-n", 0);
    expect(evaluateFieldInstruction("REF Target \\n", fromNone, "STALE").text).toBe(
      "(a)",
    );
    expect(evaluateFieldInstruction("REF Target \\w \\h", fromNone, "STALE")).toMatchObject({
      status: "resolved",
      text: "1.1(a)",
      link: "#Target",
    });
    expect(evaluateFieldInstruction("REF Target \\r", fromNone, "STALE").text).toBe(
      "1.1(a)",
    );
    const sameList = ctx.forPosition(targetId, 0);
    expect(evaluateFieldInstruction("REF Target \\r", sameList, "STALE").text).toBe(
      "(a)",
    );
  });

  it("resolves relative position before and after a bookmark", () => {
    const { doc, beforeField, afterField } = fixture();
    const ctx = createDocumentFieldContext(doc);
    const beforeCtx = ctx.forPosition(beforeField.id, 0);
    const afterCtx = ctx.forPosition(afterField.id, 0);
    expect(evaluateFieldInstruction("REF Target \\p", beforeCtx, "STALE").text).toBe(
      "below",
    );
    expect(evaluateFieldInstruction("REF Target \\p", afterCtx, "STALE").text).toBe(
      "above",
    );
  });

  it("refreshes REF number and position caches and preserves unsupported combinations", () => {
    const { doc } = fixture();
    const state = createEditorStateFromDocument(doc);
    const refreshed = refreshBodyFieldCaches(state);
    expect(refreshed.status).toBe("updated");
    const paragraphs = getDocumentSections(refreshed.state.document)[0]!
      .blocks as EditorParagraphNode[];
    const byId = new Map(paragraphs.map((p) => [p.id, p]));
    expect(byId.get("p-before")?.runs.find((r) => r.kind === "text")?.text).toBe(
      "below",
    );
    expect(
      byId.get("p-after")?.runs.find((r) => r.kind === "text")?.text,
    ).toBe("above");
    expect(byId.get("p-n")?.runs.find((r) => r.kind === "text")?.text).toBe(
      "(a)",
    );
    expect(byId.get("p-w")?.runs.find((r) => r.kind === "text")?.text).toBe(
      "1.1(a)",
    );
    expect(byId.get("p-w")?.runs.find((r) => r.kind === "text")?.styles?.link).toBe(
      "#Target",
    );
  });
});
