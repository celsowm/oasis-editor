import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { getDocumentSections } from "@/core/model.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";

function lineLabels(
  paragraphs: ReturnType<typeof createEditorParagraphFromRuns>[],
  lineNumbering: NonNullable<
    ReturnType<typeof getDocumentSections>[number]["lineNumbering"]
  >,
): string[][] {
  const document = createEditorDocument(paragraphs);
  const [section] = getDocumentSections(document);
  document.sections = [{ ...section!, lineNumbering }];
  return projectDocumentLayout(document).pages.map((page) =>
    page.blocks.flatMap((block) =>
      (block.layout?.lines ?? [])
        .map((line) => line.lineNumber?.value)
        .filter((value): value is number => value !== undefined)
        .map(String),
    ),
  );
}

function paragraph(text: string, pageBreakBefore = false) {
  const paragraph = createEditorParagraphFromRuns([{ text }]);
  if (pageBreakBefore) {
    paragraph.style = { ...(paragraph.style ?? {}), pageBreakBefore: true };
  }
  return paragraph;
}

describe("section line numbering modes", () => {
  it("labels every Nth line and honors the start offset", () => {
    const document = createEditorDocument([
      paragraph("one"),
      paragraph("two"),
      paragraph("three"),
    ]);
    const [section] = getDocumentSections(document);
    document.sections = [
      {
        ...section!,
        lineNumbering: {
          countBy: 2,
          start: 4,
          distance: 12,
          restart: "continuous",
        },
      },
    ];
    const lines = projectDocumentLayout(document).pages[0]!.blocks.flatMap(
      (block) => block.layout?.lines ?? [],
    );
    expect(lines.map((line) => line.lineNumber?.value)).toEqual([
      undefined,
      6,
      undefined,
    ]);
    expect(lines[1]!.lineNumber?.distance).toBe(12);
  });

  it("continues across pages with continuous restart and restarts for newPage", () => {
    const paragraphs = [
      paragraph("first"),
      paragraph("second", true),
    ];
    expect(
      lineLabels(paragraphs, {
        countBy: 1,
        start: 0,
        restart: "continuous",
      }),
    ).toEqual([["1"], ["2"]]);
    expect(
      lineLabels(paragraphs, {
        countBy: 1,
        start: 0,
        restart: "newPage",
      }),
    ).toEqual([["1"], ["1"]]);
  });

  it("omits paragraphs marked suppressLineNumbers from labels and counts", () => {
    const suppressed = paragraph("hidden");
    suppressed.style = { ...(suppressed.style ?? {}), suppressLineNumbers: true };
    expect(
      lineLabels([paragraph("visible"), suppressed, paragraph("last")], {
        countBy: 1,
        start: 0,
        restart: "continuous",
      }),
    ).toEqual([["1", "2"]]);
  });
});
