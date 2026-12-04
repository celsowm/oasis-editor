import { describe, expect, it } from "vitest";
import { createEditorDocument, createEditorParagraph } from "@/core/editorState.js";
import { renumberEndnotes } from "@/core/endnotes.js";
import { getDocumentSections } from "@/core/model.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import type { EditorDocument, EditorParagraphNode } from "@/core/model.js";

function withRef(id: string, endnoteId: string): EditorParagraphNode {
  return {
    id,
    type: "paragraph",
    runs: [
      { id: `${id}:t`, text: id, kind: "text" },
      {
        id: `run:${endnoteId}`,
        text: "?",
        styles: { superscript: true },
        kind: "endnoteReference",
        endnoteReference: { endnoteId },
      },
    ],
  };
}

function buildDoc(sectEnd: boolean): EditorDocument {
  const base = createEditorDocument([withRef("s1", "en:a")]);
  const [first] = getDocumentSections(base);
  base.sections = [
    sectEnd ? { ...first!, endnotePosition: "sectEnd" } : first!,
    {
      ...first!,
      id: "sec-2",
      blocks: [withRef("s2", "en:b")],
      breakType: "nextPage",
    },
  ];
  base.endnotes = {
    items: {
      "en:a": { id: "en:a", blocks: [createEditorParagraph("NOTE-A")] },
      "en:b": { id: "en:b", blocks: [createEditorParagraph("NOTE-B")] },
    },
  };
  return renumberEndnotes(base);
}

function order(document: EditorDocument): string[] {
  return projectDocumentLayout(document)
    .pages.flatMap((page) => page.blocks.map((b) => b.sourceBlock.id))
    .filter((id) => id === "s1" || id === "s2" || id.includes("en:"))
    .map((id) => (id.startsWith("endnote-flow:p:") ? id.split(":").slice(2, 4).join(":") : id));
}

describe("per-section endnote placement", () => {
  it("collects every endnote at the document end by default", () => {
    expect(order(buildDoc(false))).toEqual(["s1", "s2", "en:a", "en:b"]);
  });

  it("keeps a sectEnd section's endnotes at the end of that section", () => {
    expect(order(buildDoc(true))).toEqual(["s1", "en:a", "s2", "en:b"]);
  });
});
