import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

function documentWithWarp(preset: string) {
  const inner = createEditorParagraphFromRuns([{ text: "WAVE" }]);
  const outer = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      textBox: {
        width: 200,
        height: 80,
        body: { paddingLeft: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0 },
        blocks: [inner],
        textWarp: { preset },
      },
    },
  ]);
  return createEditorDocument([outer]);
}

describe("PDF export: a:prstTxWarp", () => {
  it("draws warped glyphs at curved baselines with rotation", async () => {
    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    const rotate = vi.spyOn(OasisPdfWriter.prototype, "rotateAbout");
    try {
      await exportEditorDocumentToPdf(documentWithWarp("textArchUp"));
      const glyphs = drawText.mock.calls
        .map((call) => call[1])
        .filter((entry) => "WAVE".includes(entry.text));
      expect(glyphs).toHaveLength(4);
      const ys = glyphs.map((glyph) => glyph.y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1);
      expect(rotate.mock.calls.some((call) => Math.abs(call[3]) > 1)).toBe(true);
    } finally {
      drawText.mockRestore();
      rotate.mockRestore();
    }
  });

  it("sets glyph opacity for fade presets", async () => {
    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    const setOpacity = vi.spyOn(OasisPdfWriter.prototype, "setOpacity");
    try {
      await exportEditorDocumentToPdf(documentWithWarp("textFadeRight"));
      const glyphs = drawText.mock.calls
        .map((call) => call[1])
        .filter((entry) => "WAVE".includes(entry.text));
      expect(glyphs).toHaveLength(4);
      const opacities = setOpacity.mock.calls.map((call) => call[1]);
      expect(opacities.length).toBeGreaterThan(0);
      expect(opacities.every((value) => value >= 0 && value <= 1)).toBe(true);
      expect(Math.min(...opacities)).toBeLessThan(1);
    } finally {
      drawText.mockRestore();
      setOpacity.mockRestore();
    }
  });

  it("keeps plain warped text on one baseline without rotation", async () => {
    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    const rotate = vi.spyOn(OasisPdfWriter.prototype, "rotateAbout");
    try {
      await exportEditorDocumentToPdf(documentWithWarp("textPlain"));
      const glyphs = drawText.mock.calls
        .map((call) => call[1])
        .filter((entry) => "WAVE".includes(entry.text));
      const ys = glyphs.map((glyph) => glyph.y);
      expect(new Set(ys).size).toBe(1);
      expect(rotate).not.toHaveBeenCalled();
    } finally {
      drawText.mockRestore();
      rotate.mockRestore();
    }
  });
});
