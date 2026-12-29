import { describe, expect, it, vi } from "vitest";
import type { EditorDocument, EditorPageSettings } from "@/core/model.js";
import {
  collectFloatingImagesFromLines,
  collectFloatingTextBoxesFromLines,
} from "@/ui/canvas/canvasFloatingReaders.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";

const pageSettings: EditorPageSettings = {
  width: 800,
  height: 1000,
  orientation: "portrait",
  margins: {
    top: 80,
    right: 90,
    bottom: 70,
    left: 100,
    header: 40,
    footer: 40,
    gutter: 10,
  },
};

function floatingImageDocument(): EditorDocument {
  return {
    id: "relative-size-pdf",
    assets: { tiny: { id: "tiny", url: "data:image/jpeg;base64,/9j/2Q==" } },
    sections: [
      {
        id: "section-1",
        pageSettings,
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            runs: [
              {
                id: "r1",
                text: "\uFFFC",
                kind: "image",
                image: {
                  src: "asset:tiny",
                  width: 50,
                  height: 40,
                  relativeWidth: { from: "margin", pct: 50000 },
                  relativeHeight: { from: "page", pct: 100000 },
                  floating: {
                    type: "floating",
                    wrap: "square",
                    positionH: { relativeFrom: "column", offset: 0 },
                    positionV: { relativeFrom: "paragraph", offset: 0 },
                  },
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("wp14:sizeRelH/V canvas and PDF parity", () => {
  it("applies relative sizes to floating canvas snapshot geometry", () => {
    const images = collectFloatingImagesFromLines({
      lines: [
        {
          top: 0,
          height: 20,
          slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
          fragments: [
            {
              startOffset: 0,
              endOffset: 1,
              image: {
                width: 50,
                height: 40,
                relativeWidth: { from: "margin", pct: 50000 },
                relativeHeight: { from: "page", pct: 100000 },
                floating: {
                  positionH: { relativeFrom: "column", offset: 0 },
                  positionV: { relativeFrom: "paragraph", offset: 0 },
                },
              },
            },
          ],
        },
      ],
      paragraphId: "p1",
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 0,
      pageLeft: 0,
      pageTop: 0,
      contentLeft: 110,
      contentTop: 80,
      paragraphTop: 80,
      lineTopOffset: 80,
      lineLeftOffset: 110,
      pageSettings,
    });
    expect(images[0]?.width).toBeCloseTo(300, 4);
    expect(images[0]?.height).toBeCloseTo(1000, 4);

    const boxes = collectFloatingTextBoxesFromLines({
      lines: [
        {
          top: 0,
          height: 20,
          slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
          fragments: [
            {
              startOffset: 0,
              endOffset: 1,
              textBox: {
                width: 40,
                height: 30,
                relativeWidth: { from: "page", pct: 25000 },
                relativeHeight: { from: "margin", pct: 50000 },
                floating: {
                  positionH: { relativeFrom: "column", offset: 0 },
                  positionV: { relativeFrom: "paragraph", offset: 0 },
                },
              },
            },
          ],
        },
      ],
      paragraphId: "p1",
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 0,
      pageLeft: 0,
      pageTop: 0,
      contentLeft: 110,
      contentTop: 80,
      contentWidth: 600,
      paragraphTop: 80,
      lineTopOffset: 80,
      lineLeftOffset: 110,
      pageSettings,
      resolveHeight: () => 30,
    });
    expect(boxes[0]?.width).toBeCloseTo(200, 4);
    expect(boxes[0]?.height).toBeCloseTo(425, 4);
  });

  it("uses the same resolved dimensions in PDF export", async () => {
    const drawImage = vi.spyOn(OasisPdfWriter.prototype, "drawImage");
    try {
      await exportEditorDocumentToPdf(floatingImageDocument());
      const drawn = drawImage.mock.calls[0]?.[1];
      expect(drawn).toBeDefined();
      // 300x1000 px → 225x750 pt.
      expect(drawn!.width).toBeCloseTo(225, 3);
      expect(drawn!.height).toBeCloseTo(750, 3);
    } finally {
      drawImage.mockRestore();
    }
  });
});
