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
import {
  layoutNativeSmartArt,
  hitTestSmartArtNode,
} from "@/ooxml/word/nativeSmartArtLayout.js";
import { layoutSmartArtGeometry } from "@/ooxml/word/smartArtSceneGeometry.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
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
      const geometry = layoutSmartArtGeometry(
        data.model,
        data.width,
        data.height,
      );
      expect(geometry.connectors).toEqual(scene.connectors);
      expect(geometry.nodes).toEqual(
        scene.nodes.map((node) => ({ ...node, label: [] })),
      );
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

  it("hit-tests painted node polygons, not blank bounding-box corners or connectors", () => {
    const data = createDefaultSmartArtData({ layout: "pyramid" });
    const scene = layoutNativeSmartArt(data.model, data.width, data.height);
    for (const node of scene.nodes)
      expect(
        hitTestSmartArtNode(scene, {
          x: node.box.x + node.box.width / 2,
          y: node.box.y + node.box.height / 2,
        })?.id,
      ).toBe(node.id);
    const first = scene.nodes[0]!;
    expect(
      hitTestSmartArtNode(scene, {
        x: first.box.x + 0.1,
        y: first.box.y + 0.1,
      }),
    ).toBeUndefined();
    const org = layoutNativeSmartArt(
      createDefaultSmartArtData({ layout: "orgChart" }).model,
      480,
      288,
    );
    const root = org.nodes[0]!,
      child = org.nodes[1]!;
    expect(
      hitTestSmartArtNode(org, {
        x: root.box.x + root.box.width / 2,
        y: (root.box.y + root.box.height + child.box.y) / 2,
      }),
    ).toBeUndefined();
    expect(hitTestSmartArtNode(org, { x: -1, y: 1 })).toBeUndefined();
  });

  it("paginates consecutive inline diagrams after DOCX reimport without an empty first line", async () => {
    let state = createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("Body text")]),
    );
    for (let i = 0; i < 8; i++) {
      state = insertNativeSmartArtAtSelection(state, {
        layout: "orgChart",
        width: 480,
        height: 288,
      });
    }
    const document = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(state.document),
    );
    const { pages } = projectDocumentLayout(document);
    const lines = pages.map((page) =>
      page.blocks.flatMap((block) => block.layout?.lines ?? []),
    );
    expect(lines.map((page) => page.length)).toEqual([2, 2, 2, 2]);
    expect(lines.flat().map((line) => line.startOffset)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(lines[0]![0]!.height).toBeGreaterThan(288);
    expect(lines[3]![1]!.fragments.at(-1)?.text).toBe("Body text");
  });

  it("applies drawing height only on the occupied line and respects exact spacing", () => {
    const paragraph = createEditorParagraph("Text");
    const state = insertNativeSmartArtAtSelection(
      createEditorStateFromDocument(createEditorDocument([paragraph])),
      { layout: "process", width: 480, height: 180 },
    );
    const source = state.document.sections![0]!.blocks[0]!;
    if (source.type !== "paragraph") throw Error("Expected a paragraph");
    const heights = (lineRule: "auto" | "exact", lineHeight: number) => {
      const document = createEditorDocument([
        {
          ...source,
          style: { ...source.style, lineRule, lineHeight },
          runs: [source.runs[0]!, { ...source.runs[1]!, text: "\nText" }],
        },
      ]);
      return projectDocumentLayout(
        document,
      ).pages[0]!.blocks[0]!.layout!.lines.map((line) => line.height);
    };
    const single = heights("auto", 1);
    expect(single[0]).toBe(180);
    expect(single[1]).toBeLessThan(180);
    expect(heights("auto", 1.5)[0]).toBeCloseTo(180 + single[1]! / 2);
    expect(heights("exact", 32)).toEqual([32, 32]);
  });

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
