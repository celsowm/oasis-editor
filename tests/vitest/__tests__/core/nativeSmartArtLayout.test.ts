import { describe, expect, it, vi } from "vitest";
import {
  createDefaultSmartArtData,
  insertNativeSmartArtAtSelection,
} from "@/core/commands/nativeSmartArt.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { layoutNativeSmartArt } from "@/ooxml/word/nativeSmartArtLayout.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

describe("authored SmartArt shared scene", () => {
  it.each([
    "orgChart",
    "process",
    "cycle",
    "pyramid",
    "list",
    "matrix",
    "hierarchy",
    "relationship",
  ])(
    "lays out every node of %s deterministically within the object",
    (layout) => {
      const data = createDefaultSmartArtData({ layout });
      const scene = layoutNativeSmartArt(data.model, data.width, data.height);
      expect(scene).toEqual(
        layoutNativeSmartArt(data.model, data.width, data.height),
      );
      expect(scene.nodes.map((node) => node.id)).toEqual(["1", "2", "3", "4"]);
      for (const node of scene.nodes) {
        expect(node.box.width).toBeGreaterThan(0);
        expect(node.box.height).toBeGreaterThan(0);
        for (const vertex of node.polygon) {
          expect(vertex.x).toBeGreaterThanOrEqual(0);
          expect(vertex.y).toBeGreaterThanOrEqual(0);
          expect(vertex.x).toBeLessThanOrEqual(data.width);
          expect(vertex.y).toBeLessThanOrEqual(data.height);
        }
        expect(node.label.length).toBeGreaterThan(0);
      }
      if (layout === "orgChart" || layout === "hierarchy")
        expect(scene.connectors).toHaveLength(3);
      if (layout === "cycle") expect(scene.connectors).toHaveLength(4);
      if (layout === "process") expect(scene.connectors).toHaveLength(3);
    },
  );

  it("reserves inline dimensions and draws actual diagram labels through the paragraph painter and PDF export", async () => {
    const state = insertNativeSmartArtAtSelection(
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("Adjacent text")]),
      ),
      { layout: "orgChart", width: 320, height: 180 },
    );
    const layout = projectDocumentLayout(state.document);
    const block = layout.pages[0]!.blocks[0]!;
    const line = block.layout!.lines.find((line) =>
      line.fragments.some((fragment) => fragment.nativeSmartArt),
    )!;
    expect(line.height).toBeGreaterThanOrEqual(180);
    const diagram = line.fragments.find((fragment) => fragment.nativeSmartArt)!;
    const slot = line.slots.find(
      (slot) => slot.offset === diagram.startOffset,
    )!;
    const nextSlot = line.slots.find(
      (slot) => slot.offset === diagram.endOffset,
    )!;
    expect(nextSlot.left - slot.left).toBeCloseTo(320);
    const fillText = vi.fn();
    const closePath = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) => {
        if (key === "fillText") return fillText;
        if (key === "closePath") return closePath;
        if (key === "measureText") return () => ({ width: 8 });
        if (key === "font" || key === "fillStyle" || key === "strokeStyle")
          return "";
        if (key === "canvas") return { width: 800, height: 1000 };
        return () => undefined;
      },
      set: () => true,
    });
    drawParagraph(
      ctx,
      block.sourceBlock as never,
      block.layout!.lines,
      state,
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    expect(fillText.mock.calls.map((call) => call[0])).toEqual(
      expect.arrayContaining(["Headings", "First", "Second", "Third"]),
    );
    expect(closePath.mock.calls.length).toBeGreaterThanOrEqual(4);
    const buffer = await (
      await exportEditorDocumentToPdfBlob(state.document)
    ).arrayBuffer();
    const pages = extractPdfPages(Buffer.from(buffer));
    const text = pages
      .flatMap((page) => page.lines.map((line) => line.text))
      .join(" ");
    for (const label of [
      "Headings",
      "First",
      "Second",
      "Third",
      "Adjacent text",
    ])
      expect(text).toContain(label);
    if (process.env.OASIS_SMARTART_PDF_FIXTURE) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(
        process.env.OASIS_SMARTART_PDF_FIXTURE,
        new Uint8Array(buffer),
      );
    }
  }, 20000);
});
