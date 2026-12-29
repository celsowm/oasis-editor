import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { collectPdfFontFamilies } from "@/export/pdf/fonts/collectPdfFontFamilies.js";
import { decodePdf } from "../import/docxTestHelpers.js";

describe("stacked ruby PDF export", () => {
  it("renders horizontal reading spans with their own styles", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "漢字",
        styles: { bold: true },
        ruby: {
          ruby: "かじ",
          align: "center",
          size: 6,
          raise: 11,
          baseSize: 12,
          readingRuns: [
            {
              text: "か",
              styles: {
                bold: true,
                fontFamily: "Reading One",
                underline: true,
                underlineColor: "#00ff00",
              },
            },
            { text: "じ", styles: { italic: true, fontFamily: "Reading Two" } },
          ],
          baseRuns: [
            {
              text: "漢",
              styles: {
                bold: true,
                underline: true,
                underlineColor: "#ff0000",
              },
            },
            {
              text: "字",
              styles: { italic: true, strike: true, color: "#0000ff" },
            },
          ],
        },
      },
    ]);
    const document = createEditorDocument([paragraph]);
    const spy = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    const lineSpy = vi.spyOn(OasisPdfWriter.prototype, "drawLine");
    try {
      expect(collectPdfFontFamilies(document)).toContain("Reading Two");
      await exportEditorDocumentToPdf(document);
      const entries = spy.mock.calls.map((call) => call[1]);
      expect(entries.find((entry) => entry.text === "漢")).toMatchObject({
        bold: true,
        italic: false,
      });
      expect(entries.find((entry) => entry.text === "字")).toMatchObject({
        bold: false,
        italic: true,
      });
      expect(entries.find((entry) => entry.text === "か")).toMatchObject({
        bold: true,
        italic: false,
      });
      expect(entries.find((entry) => entry.text === "じ")).toMatchObject({
        bold: false,
        italic: true,
      });
      const lines = lineSpy.mock.calls.map((call) => call[1]);
      expect(lines.filter((line) => line.stroke === "#ff0000")).toHaveLength(1);
      expect(lines.filter((line) => line.stroke === "#00ff00")).toHaveLength(1);
      expect(lines.filter((line) => line.stroke === "#0000ff")).toHaveLength(1);
      const red = lines.find((line) => line.stroke === "#ff0000")!;
      const blue = lines.find((line) => line.stroke === "#0000ff")!;
      expect(red.x2).toBeCloseTo(blue.x1);
    } finally {
      spy.mockRestore();
      lineSpy.mockRestore();
    }
  });
  it.each([
    ["vert", 90],
    ["vert270", -90],
  ] as const)(
    "rotates the %s text box around its center, including ruby",
    async (direction, angle) => {
      const inner = createEditorParagraphFromRuns([
        {
          text: "漢",
          ruby: {
            ruby: "かん",
            align: "center",
            size: 6,
            raise: 11,
            baseSize: 12,
          },
        },
      ]);
      const outer = createEditorParagraphFromRuns([
        {
          text: "\uFFFC",
          textBox: {
            width: 150,
            height: 100,
            body: { vert: direction },
            blocks: [inner],
          },
        },
      ]);
      const rotate = vi.spyOn(OasisPdfWriter.prototype, "rotateAbout");
      try {
        const pdf = decodePdf(
          await exportEditorDocumentToPdf(createEditorDocument([outer])),
        );
        expect(rotate.mock.calls.map((call) => call[3])).toContain(angle);
        for (const hex of ["6F22", "304B", "3093"])
          expect(pdf.match(new RegExp(`% OasisText ${hex}`, "g"))).toHaveLength(
            1,
          );
      } finally {
        rotate.mockRestore();
      }
    },
  );

  it("emits upright base and reading in adjacent columns with independent sizes", async () => {
    const inner = createEditorParagraphFromRuns([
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
          styles: { fontFamily: "Ruby Test Font" },
          baseRuns: [
            {
              text: "漢",
              styles: {
                fontSize: 16,
                underline: true,
                underlineColor: "#ff0000",
              },
            },
            { text: "字", styles: { fontSize: 16 } },
          ],
          readingRuns: [
            {
              text: "か",
              styles: { underline: true, underlineColor: "#00ff00" },
            },
            { text: "んじ", styles: {} },
          ],
        },
      },
    ]);
    const outer = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        textBox: {
          width: 150,
          height: 150,
          body: { vert: "wordArtVert" },
          blocks: [inner],
        },
      },
    ]);
    const spy = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    const lines = vi.spyOn(OasisPdfWriter.prototype, "drawLine");
    try {
      const document = createEditorDocument([outer]);
      expect(collectPdfFontFamilies(document)).toContain("Ruby Test Font");
      const pdf = decodePdf(await exportEditorDocumentToPdf(document));
      const entries = spy.mock.calls.map((call) => call[1]);
      const chars = ["漢", "字", "か", "ん", "じ"].map((char) =>
        entries.find((entry) => entry.text === char)!,
      );
      expect(chars.every(Boolean)).toBe(true);
      expect(chars[1]!.y).toBeGreaterThan(chars[0]!.y);
      expect(chars[2]!.x).toBeGreaterThan(chars[0]!.x);
      expect(chars[4]!.y).toBeGreaterThan(chars[2]!.y);
      expect(chars[0]!.fontSize).toBe(12);
      expect(chars[2]!.fontSize).toBe(6);
      expect(chars[2]!.eastAsianLanguage).toBe("ja-JP");
      const colored = lines.mock.calls
        .map((call) => call[1])
        .filter(
          (line) => line.stroke === "#ff0000" || line.stroke === "#00ff00",
        );
      expect(colored.map((line) => line.stroke)).toEqual([
        "#ff0000",
        "#00ff00",
      ]);
      expect(
        colored.every((line) => line.x1 === line.x2 && line.y2 > line.y1),
      ).toBe(true);
      for (const hex of ["6F22", "5B57", "304B", "3093", "3058"]) {
        expect(pdf.match(new RegExp(`% OasisText ${hex}`, "g"))).toHaveLength(
          1,
        );
        expect(pdf).toContain(`<${hex}> Tj`);
      }
    } finally {
      spy.mockRestore();
      lines.mockRestore();
    }
  });
});
