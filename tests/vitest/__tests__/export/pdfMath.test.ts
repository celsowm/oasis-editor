import { describe, expect, it, vi } from "vitest";
import { createEditorStateFromTexts } from "@/core/editorState.js";
import { insertMathAtSelection } from "@/core/commands/text.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

describe("PDF math rendering", () => {
  it("paints the shared fraction rule and glyph runs through the PDF writer", async () => {
    const state = insertMathAtSelection(createEditorStateFromTexts(["x"]), {
      version: 1,
      children: [
        {
          kind: "fraction",
          numerator: [{ kind: "text", value: "a" }],
          denominator: [{ kind: "text", value: "b" }],
        },
      ],
    });
    const lines = vi.spyOn(OasisPdfWriter.prototype, "drawLine");
    const texts = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      await exportEditorDocumentToPdfBlob(state.document);
      expect(lines).toHaveBeenCalled();
      const mathTexts = texts.mock.calls
        .map((call) => call[1])
        .filter(({ text }) => text === "a" || text === "b");
      expect(mathTexts.map(({ text }) => text)).toEqual(["a", "b"]);
      expect(mathTexts[0]!.y).toBeLessThan(lines.mock.calls[0]![1].y1);
      expect(mathTexts[1]!.y).toBeGreaterThan(lines.mock.calls[0]![1].y1);
      expect(
        lines.mock.calls.some(
          (call) => call[1]?.y1 === call[1]?.y2 && (call[1]?.x2 ?? 0) > (call[1]?.x1 ?? 0),
        ),
      ).toBe(true);
    } finally {
      lines.mockRestore();
      texts.mockRestore();
    }
  });
});
