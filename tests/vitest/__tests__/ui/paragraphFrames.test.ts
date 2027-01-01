import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToPdf } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import { buildCanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import { resolveCanvasSurfaceHitAtPoint } from "@/ui/canvas/CanvasHitTestService.js";

async function fixture(attributes: string, before = false, group = false) {
  const zip = new JSZip();
  const paragraph = (text: string, frame: boolean): string =>
    `<w:p><w:pPr>${frame ? `<w:framePr ${attributes}/>` : ""}<w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const body =
    paragraph("Frame", true) + (group ? paragraph("Second", true) : "");
  const normal = paragraph("Body text beside the frame", false);
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>${before ? normal + body : body + normal}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/>
    <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr></w:body></w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

describe("Positioned Word paragraph frames", () => {
  it("uses the same page coordinates for selection, PDF and a reopened DOCX", async () => {
    const doc = await fixture(
      'w:w="1800" w:x="1800" w:y="1440" w:hAnchor="page" w:vAnchor="page" w:hSpace="150" w:wrap="around"',
    );
    const state = createEditorStateFromDocument(doc);
    const layout = projectDocumentLayout(doc);
    const [frame, body] = layout.pages[0]!.blocks;
    expect(frame!.estimatedHeight).toBe(0);
    expect(frame!.paragraphFrame).toMatchObject({ x: 24, y: 0, width: 120 });
    expect(body!.layout!.lines[0]!.slots[0]!.left).toBeGreaterThanOrEqual(154);
    const surface = document.createElement("div");
    const page = document.createElement("div");
    page.dataset.renderer = "canvas";
    page.dataset.pageIndex = "0";
    surface.append(page);
    const snapshot = buildCanvasLayoutSnapshot({
      surface,
      state,
      documentLayout: layout,
    })!;
    const placed = snapshot.paragraphs[0]!;
    expect(placed.left).toBe(120);
    expect(placed.top).toBe(96);
    const hit = resolveCanvasSurfaceHitAtPoint({
      snapshot,
      state,
      clientX: 125,
      clientY: 100,
    });
    expect(hit?.paragraphId).toBe(getDocumentParagraphs(doc)[0]!.id);
    const draw = vi.spyOn(OasisPdfWriter.prototype, "drawText");
    try {
      await exportEditorDocumentToPdf(doc);
      const text = draw.mock.calls.find(
        ([, options]) => options.text === "Frame",
      )![1];
      expect(text.x).toBeCloseTo(90);
      expect(text.y).toBeGreaterThan(72);
      expect(text.y).toBeLessThan(90);
    } finally {
      draw.mockRestore();
    }
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(doc),
    );
    expect(
      projectDocumentLayout(reopened).pages[0]!.blocks[0]!.paragraphFrame,
    ).toEqual(frame!.paragraphFrame);
  });

  it("reserves one exclusion for a group anchored above preceding text", async () => {
    const doc = await fixture(
      'w:w="1800" w:h="900" w:hRule="atLeast" w:hAnchor="margin" w:vAnchor="margin" w:yAlign="top" w:xAlign="right" w:wrap="notBeside" w:vSpace="150"',
      true,
      true,
    );
    const [body, first, second] = projectDocumentLayout(doc).pages[0]!.blocks;
    expect(first!.paragraphFrame).toMatchObject({ x: 504, y: 0, width: 120 });
    expect(second!.paragraphFrame!.y).toBeGreaterThan(0);
    expect(body!.layout!.lines[0]!.top).toBeGreaterThanOrEqual(70);
  });

  it("keeps an unpositioned frame in flow and clips an exact height", async () => {
    const doc = await fixture(
      'w:w="1500" w:h="180" w:hRule="exact" w:hAnchor="text" w:x="300"',
    );
    const [frame, body] = projectDocumentLayout(doc).pages[0]!.blocks;
    expect(frame!.paragraphFrame).toEqual({
      x: 20,
      y: 0,
      width: 100,
      height: 12,
      clip: true,
    });
    expect(frame!.estimatedHeight).toBe(12);
    expect(body!.layout!.lines[0]!.top).toBe(0);
  });
});
