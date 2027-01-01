import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import type { EditorMathNode } from "@/core/model.js";
import { insertMathAtSelection } from "@/core/commands/text.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";
import { mathFontLayoutDefaults } from "@/export/pdf/fonts/mathFont.js";

const expression = {
  version: 1 as const,
  children: [
    {
      kind: "fraction" as const,
      numerator: [{ kind: "text" as const, value: "a" }],
      denominator: [{ kind: "text" as const, value: "b" }],
    },
    {
      kind: "delimiter" as const,
      begin: "(",
      end: ")",
      children: [[{ kind: "text" as const, value: "a" }]],
    },
    {
      kind: "accent" as const,
      accent: "^",
      children: [{ kind: "text" as const, value: "x" }],
    },
  ] satisfies EditorMathNode[],
};

describe("math PDF geometry oracle", () => {
  it("exports manual continuation rows as separate searchable lines", async () => {
    const document = createEditorDocument([createEditorParagraph("")]);
    const state = insertMathAtSelection(createEditorStateFromDocument(document), {
      version: 1,
      display: true,
      children: [
        { kind: "text", value: "a=b" },
        { kind: "text", value: "+c", style: { breakBefore: true, alignAt: 1 } },
      ],
    });
    const pdf = await exportEditorDocumentToPdfBlob(state.document);
    const lines = extractPdfPages(Buffer.from(await pdf.arrayBuffer()))[0]!.lines;
    expect(lines.map((line) => line.text)).toEqual(["a=b", "+c"]);
    expect(lines[1]!.x).toBeGreaterThan(lines[0]!.x);
    expect(lines[1]!.y).toBeGreaterThan(lines[0]!.y);
  });

  it("exports a font-driven equation with searchable text and a fraction rule", async () => {
    const document = createEditorDocument([
      createEditorParagraph("Math geometry fixture"),
    ]);
    const state = insertMathAtSelection(
      createEditorStateFromDocument(document),
      expression,
    );
    const buffer = await (
      await exportEditorDocumentToPdfBlob(state.document)
    ).arrayBuffer();
    const pages = extractPdfPages(Buffer.from(buffer));
    expect(pages).toHaveLength(1);
    const texts = pages[0]!.lines.map((line) => line.text).join("");
    expect(texts).toContain("Math geometry fixture");
    expect(texts).toContain("a");
    expect(texts).toContain("b");
    const horizontal = pages[0]!.rules.filter(
      (rule) => Math.abs(rule.y1 - rule.y2) < 0.75 && rule.x2 > rule.x1,
    );
    expect(horizontal.length).toBeGreaterThan(0);
    // The bundled OFL MATH table supplies the fraction geometry.
    expect(mathFontLayoutDefaults().mathTable).toBeDefined();

    if (process.env.OASIS_PDF_SIZE_ARTIFACTS === "1") {
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir("test-results/pdf-size", { recursive: true });
      await writeFile(
        "test-results/pdf-size/math-geometry.pdf",
        new Uint8Array(buffer),
      );
      const second = await (
        await exportEditorDocumentToPdfBlob(state.document)
      ).arrayBuffer();
      await writeFile(
        "test-results/pdf-size/math-geometry-repeat.pdf",
        new Uint8Array(second),
      );
    }
  }, 20000);
});
