import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

describe("PDF export: freeform shapes", () => {
  it("draws closed freeform paths filled and all paths stroked", async () => {
    const inner = createEditorParagraphFromRuns([{ text: "Freeform" }]);
    const outer = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        textBox: {
          width: 100,
          height: 50,
          blocks: [inner],
          shape: {
            fill: "#FFFFFF",
            borderColor: "#000000",
            borderWidthPt: 1,
            freeform: {
              width: 100,
              height: 50,
              paths: [
                {
                  points: [
                    { x: 0, y: 0 },
                    { x: 100, y: 0 },
                    { x: 50, y: 50 },
                  ],
                  closed: true,
                },
                {
                  points: [
                    { x: 10, y: 10 },
                    { x: 20, y: 20 },
                  ],
                  closed: false,
                  fill: false,
                },
              ],
            },
          },
        },
      },
    ]);
    const drawPath = vi.spyOn(OasisPdfWriter.prototype, "drawPath");
    try {
      await exportEditorDocumentToPdf(createEditorDocument([outer]));
      const calls = drawPath.mock.calls.map((call) => call[1]);
      const fill = calls.find((call) => call.fill === "#FFFFFF");
      const stroke = calls.find((call) => call.stroke === "#000000");
      const fillMove = fill?.segments[0] as { type: string; x: number; y: number };
      expect(fill?.segments).toHaveLength(4);
      expect(fill?.segments[1]).toEqual({
        type: "line",
        x: fillMove.x + 75,
        y: fillMove.y,
      });
      expect(fill?.segments[2]).toEqual({
        type: "line",
        x: fillMove.x + 37.5,
        y: fillMove.y + 37.5,
      });
      expect(fill?.segments[3]).toEqual({ type: "close" });
      expect(stroke?.segments.length).toBeGreaterThan(fill?.segments.length ?? 0);
      expect(stroke?.segments).toContainEqual({
        type: "move",
        x: fillMove.x + 7.5,
        y: fillMove.y + 7.5,
      });
    } finally {
      drawPath.mockRestore();
    }
  });
});
