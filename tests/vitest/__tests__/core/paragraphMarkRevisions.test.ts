import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { EditorParagraphNode } from "@/core/model.js";
import { projectTrackedRevisions } from "@/core/document/trackedRevisions.js";
import {
  acceptRevisionsInSelection,
  collectAllRevisionIds,
  rejectRevisionsInSelection,
} from "@/core/commands/history.js";
import { focusRevisionById } from "@/core/commands/reviewNavigation.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function docxXml(body: string): string {
  return `<w:document xmlns:w="${W}"><w:body>${body}<w:sectPr/></w:body></w:document>`;
}

async function importBody(body: string) {
  const zip = new JSZip();
  zip.file("word/document.xml", docxXml(body));
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

function paragraphs(document: Awaited<ReturnType<typeof importBody>>) {
  return (document.sections?.[0]?.blocks ?? []).filter(
    (block): block is EditorParagraphNode => block.type === "paragraph",
  );
}

function text(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run) => run.text).join("");
}

describe("paragraph-mark revisions", () => {
  it("imports tracked mark revisions, mark formatting and mark formatting changes", async () => {
    const document = await importBody(
      `<w:p><w:pPr><w:rPr><w:ins w:id="10" w:author="Editor" w:date="2026-01-01T00:00:00Z"/><w:b/><w:rPrChange w:id="11" w:author="Editor" w:date="2026-01-01T00:00:00Z"><w:rPr/></w:rPrChange></w:rPr></w:pPr><w:r><w:t>One</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Two</w:t></w:r></w:p>`,
    );
    const first = paragraphs(document)[0]!;
    expect(first.mark?.revision).toMatchObject({
      id: "10",
      type: "insert",
      author: "Editor",
    });
    expect(first.mark?.style?.bold).toBe(true);
    expect(first.mark?.style?.propertyRevision).toMatchObject({
      id: "11",
      previous: {},
    });

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('<w:ins w:id="10"');
    expect(xml).toContain("<w:rPrChange");
    const reopened = await importDocxToEditorDocument(exported);
    expect(paragraphs(reopened)[0]!.mark?.revision).toMatchObject({
      id: "10",
      type: "insert",
    });
    expect(paragraphs(reopened)[0]!.mark?.style?.bold).toBe(true);
  });

  it("accepts a deleted paragraph mark by joining the following paragraph", async () => {
    const document = await importBody(
      `<w:p><w:pPr><w:rPr><w:del w:id="20" w:author="Editor" w:date="2026-01-01T00:00:00Z"/></w:rPr></w:pPr><w:r><w:t>One</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Two</w:t></w:r></w:p>`,
    );
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    const joined = paragraphs(final.document);
    expect(joined).toHaveLength(1);
    expect(text(joined[0]!)).toBe("OneTwo");
    expect(joined[0]!.mark?.revision).toBeUndefined();

    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    expect(paragraphs(original.document).map(text)).toEqual(["One", "Two"]);
    expect(paragraphs(original.document)[0]!.mark?.revision).toBeUndefined();
  });

  it("rejects an inserted paragraph mark by joining the following paragraph", async () => {
    const document = await importBody(
      `<w:p><w:pPr><w:rPr><w:ins w:id="21" w:author="Editor" w:date="2026-01-01T00:00:00Z"/></w:rPr></w:pPr><w:r><w:t>One</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Two</w:t></w:r></w:p>`,
    );
    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    const joined = paragraphs(original.document);
    expect(joined).toHaveLength(1);
    expect(text(joined[0]!)).toBe("OneTwo");
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    expect(paragraphs(final.document).map(text)).toEqual(["One", "Two"]);
  });

  it("resolves move paragraph marks with move semantics", async () => {
    const document = await importBody(
      `<w:p><w:pPr><w:rPr><w:moveFrom w:id="22" w:author="Editor" w:date="2026-01-01T00:00:00Z"/></w:rPr></w:pPr><w:r><w:t>One</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Two</w:t></w:r></w:p>`,
    );
    const mark = paragraphs(document)[0]!.mark;
    expect(mark?.revision).toMatchObject({ id: "22", type: "delete", move: "from" });
    const final = projectTrackedRevisions(document, "final");
    expect(paragraphs(final.document).map(text)).toEqual(["OneTwo"]);
  });

  it("resolves mark formatting revisions and exposes mark ids to accept/reject", async () => {
    const document = await importBody(
      `<w:p><w:pPr><w:rPr><w:ins w:id="30" w:author="Editor" w:date="2026-01-01T00:00:00Z"/><w:b/><w:rPrChange w:id="31" w:author="Editor" w:date="2026-01-01T00:00:00Z"><w:rPr/></w:rPrChange></w:rPr></w:pPr><w:r><w:t>One</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Two</w:t></w:r></w:p>`,
    );
    const state = createEditorStateFromDocument(document);
    expect([...collectAllRevisionIds(state)].sort()).toEqual(["30", "31"]);

    const acceptedFormat = acceptRevisionsInSelection(
      focusRevisionById(state, "31"),
    );
    const acceptedParagraph = paragraphs(acceptedFormat.document)[0]!;
    expect(acceptedParagraph.mark?.style?.bold).toBe(true);
    expect(acceptedParagraph.mark?.style?.propertyRevision).toBeUndefined();

    const rejectedFormat = rejectRevisionsInSelection(
      focusRevisionById(state, "31"),
    );
    const rejectedParagraph = paragraphs(rejectedFormat.document)[0]!;
    expect(rejectedParagraph.mark?.style?.bold).toBeUndefined();
    expect(rejectedParagraph.mark?.style?.propertyRevision).toBeUndefined();

    const acceptedMark = acceptRevisionsInSelection(
      focusRevisionById(state, "30"),
    );
    expect(paragraphs(acceptedMark.document).map(text)).toEqual(["One", "Two"]);
    const rejectedMark = rejectRevisionsInSelection(
      focusRevisionById(state, "30"),
    );
    expect(paragraphs(rejectedMark.document).map(text)).toEqual(["OneTwo"]);
  });
});
