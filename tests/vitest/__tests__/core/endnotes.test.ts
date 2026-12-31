import { describe, it, expect } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import {
  collectEndnoteReferences,
  listReferencedEndnotes,
  renumberEndnotes,
} from "@/core/endnotes.js";
import type {
  EditorDocument,
  EditorParagraphNode,
  EditorTextRun,
} from "@/core/model.js";

function refRun(endnoteId: string): EditorTextRun {
  return {
    id: `run:${endnoteId}`,
    text: "?",
    styles: { superscript: true },
    kind: "endnoteReference",
    endnoteReference: { endnoteId },
  };
}

function buildDoc(refOrder: string[], itemIds: string[]): EditorDocument {
  const paragraph: EditorParagraphNode = {
    id: "paragraph:body",
    type: "paragraph",
    runs: [{ id: "run:lead", text: "body", kind: "text" as const }, ...refOrder.map(refRun)],
  };
  const doc = createEditorDocument([paragraph]);
  doc.endnotes = {
    items: Object.fromEntries(
      itemIds.map((id) => [id, { id, blocks: [createEditorParagraph(id)] }]),
    ),
  };
  return doc;
}

describe("core/endnotes", () => {
  it("materializes inline markers in reading order", () => {
    const doc = buildDoc(
      ["endnote:b", "endnote:a"],
      ["endnote:a", "endnote:b"],
    );
    const next = renumberEndnotes(doc);
    const refs = collectEndnoteReferences(next);
    // First referenced run (endnote:b) becomes "1", second ("endnote:a") "2".
    expect(refs.map((r) => r.run.text)).toEqual(["1", "2"]);
  });

  it("prunes endnote bodies that are no longer referenced", () => {
    const doc = buildDoc(["endnote:a"], ["endnote:a", "endnote:orphan"]);
    const next = renumberEndnotes(doc);
    expect(Object.keys(next.endnotes!.items)).toEqual(["endnote:a"]);
  });

  it("indexes referenced endnotes uniquely in document order", () => {
    const doc = buildDoc(
      ["endnote:a", "endnote:a", "endnote:b"],
      ["endnote:a", "endnote:b"],
    );
    const list = listReferencedEndnotes(doc);
    expect(list.map((e) => e.endnoteId)).toEqual(["endnote:a", "endnote:b"]);
    expect(list.map((e) => e.index)).toEqual([1, 2]);
  });
});

describe("note numbering restart rules", () => {
  it("restarts note markers in each section when numRestart is eachSect", async () => {
    const { getDocumentSections } = await import("@/core/model.js");
    const doc = buildDoc(["endnote:a"], ["endnote:a"]);
    const secondParagraph = createEditorParagraph("second section");
    const secondRef: EditorTextRun = {
      id: "run:second-ref",
      text: "?",
      styles: { superscript: true },
      kind: "endnoteReference",
      endnoteReference: { endnoteId: "endnote:b" },
    };
    secondParagraph.runs.push(secondRef);
    doc.endnotes!.items["endnote:b"] = {
      id: "endnote:b",
      blocks: [createEditorParagraph("b")],
    };
    const sections = getDocumentSections(doc);
    doc.sections = [
      sections[0]!,
      { ...sections[0]!, id: "section:second", blocks: [secondParagraph] },
    ];
    doc.endnotes!.settings = { restart: "eachSection" };
    const restarted = renumberEndnotes(doc);
    const refs = collectEndnoteReferences(restarted);
    expect(refs.map((entry) => entry.run.text)).toEqual(["1", "1"]);

    doc.endnotes!.settings = { restart: "continuous" };
    const continuous = renumberEndnotes(doc);
    expect(
      collectEndnoteReferences(continuous).map((entry) => entry.run.text),
    ).toEqual(["1", "2"]);
  });
});
