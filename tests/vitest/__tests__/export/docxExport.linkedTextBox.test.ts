import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { getDocumentParagraphs, type EditorTextBoxData } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import {
  projectStackedTextBox,
  projectTextBoxContent,
} from "@/layoutProjection/textBoxFlow.js";

function box(
  sequence: number,
  width: number,
  height: number,
): EditorTextBoxData {
  return { width, height, blocks: [], link: { id: 42, sequence } };
}

function documentWith(...boxes: EditorTextBoxData[]) {
  return createEditorDocument(
    boxes.map((textBox) =>
      createEditorParagraphFromRuns([{ text: "\uFFFC", textBox }]),
    ),
  );
}

function visibleText(
  document: ReturnType<typeof documentWith>,
  box: EditorTextBoxData,
) {
  return projectTextBoxContent(document, box, box.width, box.height, 0)
    .flatMap((block) => block.layout?.lines ?? [])
    .flatMap((line) => line.fragments.map((fragment) => fragment.text))
    .join("");
}

describe("Linked WordprocessingShape text boxes", () => {
  it("moves a complete ruby annotation to the next stacked frame", () => {
    const head = box(0, 30, 40);
    head.body = { vert: "wordArtVert" };
    head.blocks = [
      createEditorParagraphFromRuns([
        { text: "A", styles: { fontSize: 16 } },
        {
          text: "漢字",
          styles: { fontSize: 16 },
          ruby: {
            ruby: "かんじ",
            align: "center",
            size: 6,
            raise: 11,
            baseSize: 12,
            lang: "ja-JP",
          },
        },
      ]),
    ];
    const tail = box(1, 100, 100);
    tail.body = { vert: "wordArtVert" };
    const doc = documentWith(head, tail);
    const layout = (frame: EditorTextBoxData) =>
      projectStackedTextBox(
        doc,
        frame,
        { x: 0, y: 0, width: frame.width, height: frame.height },
        0,
      )[0]!;
    expect(layout(head).glyphs.map((glyph) => glyph.char)).toEqual(["A"]);
    expect(layout(head).readings).toHaveLength(0);
    expect(
      layout(tail)
        .glyphs.map((glyph) => glyph.char)
        .join(""),
    ).toBe("漢字");
    expect(
      layout(tail)
        .readings.map((glyph) => glyph.char)
        .join(""),
    ).toBe("かんじ");
  });

  it("flows stacked columns into a horizontal frame without splitting a surrogate pair", () => {
    const head = box(0, 20, 40);
    head.body = { vert: "wordArtVert" };
    head.blocks = [
      createEditorParagraphFromRuns([
        { text: "A😀BCDE", styles: { fontSize: 16 } },
      ]),
    ];
    const tail = box(1, 180, 100);
    const doc = documentWith(head, tail);
    const layouts = projectStackedTextBox(
      doc,
      head,
      { x: 0, y: 0, width: 20, height: 40 },
      0,
    );
    expect(layouts[0]!.glyphs.map((glyph) => glyph.char)).toEqual(["A", "😀"]);
    expect(visibleText(doc, tail)).toBe("BCDE");
  });

  it("draws overflow in a stacked PDF frame exactly once", async () => {
    const head = box(0, 20, 40);
    head.body = { vert: "wordArtVert" };
    head.blocks = [
      createEditorParagraphFromRuns([
        { text: "ABCDEF", styles: { fontSize: 16 } },
      ]),
    ];
    const tail = box(1, 100, 100);
    tail.body = { vert: "wordArtVert" };
    const draw = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      await exportEditorDocumentToPdf(documentWith(head, tail));
      const glyphs = draw.mock.calls
        .map(([, options]) => options)
        .filter((item) => /^[A-F]$/.test(item.text));
      expect(glyphs.map((item) => item.text).join("")).toBe("ABCDEF");
      expect(glyphs[2]!.y).toBeGreaterThan(glyphs[1]!.y);
    } finally {
      draw.mockRestore();
    }
  });

  it("draws the continuation in the second PDF frame, including after a text edit", async () => {
    const head = box(0, 200, 32);
    const tail = box(1, 200, 120);
    const draw = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      for (const word of ["Before", "After"]) {
        draw.mockClear();
        const story = createEditorParagraphFromRuns([{ text: "First" }]);
        const edited = createEditorParagraphFromRuns([{ text: word }]);
        await exportEditorDocumentToPdf(
          documentWith({ ...head, blocks: [story, edited] }, tail),
        );
        const calls = draw.mock.calls.map(([, options]) => options);
        expect(calls.filter((item) => item.text === word)).toHaveLength(1);
        expect(calls.find((item) => item.text === word)!.y).toBeGreaterThan(
          calls.find((item) => item.text === "First")!.y,
        );
      }
    } finally {
      draw.mockRestore();
    }
  });

  it("stores the story once, then flows it in sequence order across different widths", async () => {
    const head = box(0, 85, 40);
    const text =
      "An opening paragraph with several words followed by a longer passage in a second style.";
    head.blocks = [
      createEditorParagraphFromRuns([
        { text: text.slice(0, 30) },
        { text: text.slice(30), styles: { bold: true } },
      ]),
    ];
    const middle = box(1, 120, 40);
    const tail = box(2, 500, 200);
    const saved = await exportEditorDocumentToDocx(
      documentWith(tail, head, middle),
    );
    const zip = await JSZip.loadAsync(saved);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml.match(/<w:txbxContent>/g)).toHaveLength(1);
    expect(xml).toContain('<wps:txbx id="42">');
    expect(xml).toContain('<wps:linkedTxbx id="42" seq="2"/>');
    const doc = await importDocxToEditorDocument(saved);
    const boxes = getDocumentParagraphs(doc).flatMap((p) =>
      p.runs.flatMap((r) => (r.kind === "textBox" ? [r.textBox] : [])),
    );
    expect(boxes.map((b) => b.link?.sequence)).toEqual([2, 0, 1]);
    const parts = [boxes[1]!, boxes[2]!, boxes[0]!].map((b) =>
      visibleText(doc, b),
    );
    expect(parts.every(Boolean)).toBe(true);
    expect(parts.join("")).toBe(text);
    expect(boxes[0]!.blocks).toHaveLength(0);
    const resized = documentWith(
      { ...boxes[1]!, height: 500 },
      boxes[2]!,
      boxes[0]!,
    );
    expect(visibleText(resized, boxes[2]!)).toBe("");
  });

  it("keeps unrelated stories and orphan references separate", () => {
    const head = box(0, 70, 40);
    head.blocks = [
      createEditorParagraphFromRuns([{ text: "A long paragraph ".repeat(10) }]),
    ];
    const tail = box(1, 200, 200);
    expect(visibleText(documentWith(head, tail), tail)).toContain("paragraph");
    expect(visibleText(documentWith(head, tail, { ...head }), tail)).toBe("");
    expect(visibleText(documentWith(tail), tail)).toBe("");
  });

  it("passes a whole line to the next box if the first has no room after insets", () => {
    const head = box(0, 150, 30);
    head.body = { paddingTop: 13, paddingBottom: 13 };
    head.blocks = [createEditorParagraphFromRuns([{ text: "A whole line" }])];
    const tail = box(1, 200, 200);
    const doc = documentWith(head, tail);
    expect(visibleText(doc, head)).toBe("");
    expect(visibleText(doc, tail)).toBe("A whole line");
  });
});
