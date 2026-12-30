import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import {
  collectInlineImagesFromLines,
  collectInlineTextBoxesFromLines,
} from "@/ui/canvas/canvasInlineReaders.js";
import {
  collectFloatingImagesFromLines,
  collectFloatingTextBoxesFromLines,
} from "@/ui/canvas/canvasFloatingReaders.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { EditorPageSettings } from "@/core/model.js";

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

const floating = {
  positionH: { relativeFrom: "column", offset: 0 },
  positionV: { relativeFrom: "paragraph", offset: 0 },
};

describe("hidden drawing visibility (wp:docPr/@hidden)", () => {
  it("excludes hidden inline and floating objects from canvas snapshots", () => {
    const lines = [
      {
        top: 0,
        height: 20,
        slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
        fragments: [
          {
            startOffset: 0,
            endOffset: 1,
            image: { width: 40, height: 30, hidden: true },
            textBox: { width: 40, height: 30, hidden: true },
          },
        ],
      },
    ];
    expect(
      collectInlineImagesFromLines({
        lines,
        paragraphId: "p",
        paragraphIndex: 0,
        zone: "main",
        pageIndex: 0,
        lineTopOffset: 0,
        lineLeftOffset: 0,
      }),
    ).toHaveLength(0);
    expect(
      collectInlineTextBoxesFromLines({
        lines,
        paragraphId: "p",
        paragraphIndex: 0,
        zone: "main",
        pageIndex: 0,
        lineTopOffset: 0,
        lineLeftOffset: 0,
        resolveHeight: () => 30,
      }),
    ).toHaveLength(0);

    const floatingLines = [
      {
        top: 0,
        height: 20,
        slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
        fragments: [
          {
            startOffset: 0,
            endOffset: 1,
            image: {
              width: 40,
              height: 30,
              hidden: true,
              floating,
            },
            textBox: {
              width: 40,
              height: 30,
              hidden: true,
              floating,
            },
          },
        ],
      },
    ];
    expect(
      collectFloatingImagesFromLines({
        lines: floatingLines,
        paragraphId: "p",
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
      }),
    ).toHaveLength(0);
    expect(
      collectFloatingTextBoxesFromLines({
        lines: floatingLines,
        paragraphId: "p",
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
      }),
    ).toHaveLength(0);
  });

  it("does not paint hidden images or text boxes in PDF export", async () => {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: "asset:tiny",
          width: 32,
          height: 24,
          hidden: true,
        },
      },
      {
        text: "\uFFFC",
        textBox: {
          width: 80,
          height: 40,
          hidden: true,
          blocks: [createEditorParagraphFromRuns([{ text: "HiddenBox" }])],
        },
      },
    ]);
    const document = createEditorDocument([paragraph]);
    document.assets = {
      tiny: { id: "tiny", url: "data:image/jpeg;base64,/9j/2Q==" },
    };
    const drawImage = vi.spyOn(OasisPdfWriter.prototype, "drawImage");
    const drawText = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      await exportEditorDocumentToPdf(document);
      expect(drawImage).not.toHaveBeenCalled();
      expect(
        drawText.mock.calls.some(([, options]) =>
          options.text.includes("HiddenBox"),
        ),
      ).toBe(false);
    } finally {
      drawImage.mockRestore();
      drawText.mockRestore();
    }
  });
});
