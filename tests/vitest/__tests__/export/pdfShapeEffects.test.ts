import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

describe("PDF export: shape effects", () => {
  it("draws outer shadow and glow paths before the main shape", async () => {
    const inner = createEditorParagraphFromRuns([{ text: "Shape" }]);
    const outer = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        textBox: {
          width: 100,
          height: 50,
          blocks: [inner],
          shape: {
            preset: "rect",
            fill: "#FFFFFF",
            borderColor: "#000000",
            borderWidthPt: 1,
            effects: {
              outerShadow: {
                color: "#112233",
                alpha: 0.5,
                blurPt: 2,
                distPt: 3,
                dirDeg: 90,
              },
              glow: { color: "#FF0000", alpha: 0.4, radiusPt: 8 },
              softEdge: { radiusPt: 5 },
            },
          },
        },
      },
    ]);
    const drawPath = vi.spyOn(OasisPdfWriter.prototype, "drawPath");
    const setOpacity = vi.spyOn(OasisPdfWriter.prototype, "setOpacity");
    try {
      await exportEditorDocumentToPdf(
        createEditorDocument([outer]),
      );
      const calls = drawPath.mock.calls.map((call) => call[1]);
      const shadowIndex = calls.findIndex((call) => call.fill === "#112233");
      const glowIndex = calls.findIndex((call) => call.stroke === "#FF0000");
      const mainIndex = calls.findIndex((call) => call.fill === "#FFFFFF");
      expect(shadowIndex).toBeGreaterThanOrEqual(0);
      expect(glowIndex).toBeGreaterThan(shadowIndex);
      expect(mainIndex).toBeGreaterThan(glowIndex);
      expect(setOpacity.mock.calls.map((call) => call[1])).toContain(0.5);
      expect(setOpacity.mock.calls.map((call) => call[1])).toContain(0.4);
    } finally {
      drawPath.mockRestore();
      setOpacity.mockRestore();
    }
  });
});
