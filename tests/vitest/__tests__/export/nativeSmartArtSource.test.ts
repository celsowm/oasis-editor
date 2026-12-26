import {
  canConvertSelectedImportedSmartArt,
  convertSelectedImportedSmartArt,
} from "@/core/commands/nativeSmartArtConversion.js";
import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  insertNativeSmartArtAtSelection,
  setNativeSmartArtNodeText,
  addNativeSmartArtShape,
  resizeSelectedNativeSmartArtTo,
} from "@/core/commands/nativeSmartArt.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import {
  attachDocxSourcePackage,
  captureDocxSourcePackage,
} from "@/import/docx/opc/sourcePackage.js";
import {
  resolveNativeSmartArtRun,
  resolveConvertibleSmartArt,
} from "@/ooxml/word/nativeSmartArtSource.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

async function fixture() {
  const state = insertNativeSmartArtAtSelection(
    createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("Neighbor")]),
    ),
    { layout: "orgChart", width: 320, height: 180 },
  );
  const buffer = await exportEditorDocumentToDocx(state.document);
  const doc = await attachDocxSourcePackage(
    await importDocxToEditorDocument(buffer),
    buffer,
  );
  const sourcePackage = doc.sourcePackage!;
  const run = getDocumentParagraphs(doc)
    .flatMap((p) => p.runs)
    .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
  if (!run || run.kind !== "opaque") throw Error("No imported diagram");
  return { buffer, doc, source: sourcePackage, run: run.opaque };
}

describe("source-backed SmartArt preview", () => {
  it("projects the actual logical tree and preserves the exact source bytes", async () => {
    const { buffer, doc, source, run } = await fixture();
    const projected = resolveNativeSmartArtRun(source, run);
    expect(projected?.model.layout).toBe("orgChart");
    expect(projected?.model.nodes.get("1")?.children).toEqual(["2", "3", "4"]);
    expect(projected?.width).toBe(320);
    expect(projected?.height).toBe(180);
    const original = await JSZip.loadAsync(buffer);
    const rebuilt = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    for (const name of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await rebuilt.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
    }
  });

  it("projects a minimized Word-style two-part diagram with a default layout category", async () => {
    const { buffer } = await fixture();
    const zip = await JSZip.loadAsync(buffer);
    const dataPath = "word/diagrams/data1.xml";
    const layoutPath = "word/diagrams/layout1.xml";
    const uri = "urn:microsoft.com/office/officeart/2005/8/layout/default";
    const data = (await zip.file(dataPath)!.async("string"))
      .replace(
        'loTypeId="urn:oasis-editor:smartart:orgChart"',
        `loTypeId="${uri}" loCatId="list"`,
      )
      .replace(/<dgm:extLst>.*?<\/dgm:extLst>/, "");
    const layout = (await zip.file(layoutPath)!.async("string")).replace(
      "urn:oasis-editor:smartart:orgChart",
      uri,
    );
    zip.file(dataPath, data);
    zip.file(layoutPath, layout);
    const storyPath = "word/document.xml";
    zip.file(
      storyPath,
      (await zip.file(storyPath)!.async("string")).replace(
        / r:(?:qs|cs)="[^"]+"/g,
        "",
      ),
    );
    const relPath = "word/_rels/document.xml.rels";
    zip.file(
      relPath,
      (await zip.file(relPath)!.async("string")).replace(
        /<Relationship\b[^>]*Type="[^"]*\/diagram(?:QuickStyle|Colors|Drawing)"[^>]*\/>/g,
        "",
      ),
    );
    const contentPath = "[Content_Types].xml";
    zip.file(
      contentPath,
      (await zip.file(contentPath)!.async("string")).replace(
        /<Override\b[^>]*PartName="\/word\/diagrams\/(?:style|colors|drawing)1.xml"[^>]*\/>/g,
        "",
      ),
    );
    zip.remove("word/diagrams/style1.xml");
    zip.remove("word/diagrams/colors1.xml");
    zip.remove("word/diagrams/drawing1.xml");
    const input = await zip.generateAsync({ type: "arraybuffer" });
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
    if (!run || run.kind !== "opaque") throw Error("No imported diagram");
    expect(
      resolveNativeSmartArtRun(doc.sourcePackage, run.opaque)?.model.layout,
    ).toBe("list");
    expect(
      resolveConvertibleSmartArt(doc.sourcePackage, run.opaque),
    ).toBeUndefined();
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    expect(await output.file(dataPath)?.async("string")).toBe(data);
    expect(await output.file(layoutPath)?.async("string")).toBe(layout);
  });

  it("does not guess owner, follow external or wrong-type relationships, or interpret mismatched layout", async () => {
    const { source, run } = await fixture();
    expect(
      resolveNativeSmartArtRun(
        {
          ...source,
          opaqueObjects: [...source.opaqueObjects!, ...source.opaqueObjects!],
        },
        run,
      ),
    ).toBeUndefined();
    const owner = source.parts[source.mainDocumentPart]!;
    const dm = owner.relationships!.find((r) =>
      r.type.endsWith("/diagramData"),
    )!;
    for (const replacement of [
      {
        ...dm,
        targetMode: "External" as const,
        target: "https://example.invalid/data.xml",
      },
      { ...dm, type: "wrong" },
      { ...dm, resolvedTarget: "word/diagrams/layout1.xml" },
    ]) {
      const modified = {
        ...source,
        parts: {
          ...source.parts,
          [source.mainDocumentPart]: {
            ...owner,
            relationships: owner.relationships!.map((r) =>
              r.id === dm.id ? replacement : r,
            ),
          },
        },
      };
      expect(resolveNativeSmartArtRun(modified, run)).toBeUndefined();
    }
    const layout = source.parts["word/diagrams/layout1.xml"]!;
    expect(
      resolveNativeSmartArtRun(
        {
          ...source,
          parts: {
            ...source.parts,
            [layout.path]: {
              ...layout,
              data: layout.data.replace(
                "urn:oasis-editor:smartart:orgChart",
                "urn:oasis-editor:smartart:cycle",
              ),
            },
          },
        },
        run,
      ),
    ).toBeUndefined();
  });

  it("converts an exact authored source to an editable run and exports its changed data without losing surrounding text", async () => {
    const { doc, source, run } = await fixture();
    expect(resolveConvertibleSmartArt(source, run)).toBeDefined();
    const base = createEditorStateFromDocument(doc);
    const paragraph = getParagraphs(base)[0]!;
    let offset = 0;
    for (const r of paragraph.runs) {
      if (r.kind === "opaque") break;
      offset += r.text.length;
    }
    const selected = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, offset),
        focus: paragraphOffsetToPosition(paragraph, offset + 1),
      },
    };
    expect(canConvertSelectedImportedSmartArt(selected)).toBe(true);
    const converted = convertSelectedImportedSmartArt(selected);
    expect(converted.document.opaqueDeletionIntents).toHaveLength(1);
    expect(
      getParagraphs(converted)[0]!.runs.some(
        (r) => r.kind === "nativeSmartArt",
      ),
    ).toBe(true);
    const edited = setNativeSmartArtNodeText(converted, {
      nodeId: "1",
      text: "Diretoria",
    });
    const buffer = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const zip = await JSZip.loadAsync(buffer);
    expect(
      await zip.file("word/diagrams/data2.xml")?.async("string"),
    ).toContain("Diretoria");
    expect(await zip.file("word/document.xml")?.async("string")).toContain(
      "Neighbor",
    );
    const again = await captureDocxSourcePackage(buffer);
    expect(
      again.opaqueObjects?.filter((o) => o.kind === "diagram"),
    ).toHaveLength(1);
    expect(again.opaqueObjects?.[0]?.partPaths).toContain(
      "word/diagrams/data2.xml",
    );
    expect(again.opaqueObjects?.[0]?.partPaths).toContain(
      "word/diagrams/drawing2.xml",
    );
    expect(
      await zip.file("word/diagrams/drawing2.xml")?.async("string"),
    ).toContain("Diretoria");
    expect(await zip.file("word/diagrams/drawing1.xml")?.async("string")).toBe(
      source.parts["word/diagrams/drawing1.xml"]?.data,
    );
  });

  it("reopens an edited canonical graph with arbitrary node IDs and fractional dimensions", async () => {
    let state = insertNativeSmartArtAtSelection(
      createEditorStateFromDocument(
        createEditorDocument([createEditorParagraph("Neighbor")]),
      ),
      { layout: "pyramid" },
    );
    const paragraph = getParagraphs(state)[0]!;
    const offset = paragraph.runs
      .slice(
        0,
        paragraph.runs.findIndex((r) => r.kind === "nativeSmartArt"),
      )
      .reduce((n, r) => n + r.text.length, 0);
    state = {
      ...state,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, offset),
        focus: paragraphOffsetToPosition(paragraph, offset + 1),
      },
    };
    state = addNativeSmartArtShape(state, {
      id: "custom-node",
      parentId: "1",
      insertAt: 0,
      text: "New <node> & label",
    });
    state = setNativeSmartArtNodeText(state, { nodeId: "2", text: "" });
    state = resizeSelectedNativeSmartArtTo(state, {
      width: 331.123456,
      height: 201.654321,
    });
    const buffer = await exportEditorDocumentToDocx(state.document);
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque");
    if (!run || run.kind !== "opaque") throw Error("No imported diagram");
    const editable = resolveConvertibleSmartArt(doc.sourcePackage, run.opaque);
    expect(editable?.diagram.model.nodes.get("2")?.text).toBe(
      "New <node> & label",
    );
    expect(editable?.diagram.model.nodes.get("3")?.text).toBeUndefined();
    expect(editable?.diagram.width).toBeCloseTo(331.123456, 3);
  });

  it("rejects a foreign drawing cache while retaining the source preview", async () => {
    const { source, run } = await fixture();
    const path = "word/diagrams/drawing1.xml";
    const changed = structuredClone(source);
    changed.parts[path]!.data = changed.parts[path]!.data.replace(
      "SmartArt node",
      "Foreign node",
    );
    expect(resolveNativeSmartArtRun(changed, run)).toBeDefined();
    expect(resolveConvertibleSmartArt(changed, run)).toBeUndefined();
  });

  it("rejects noncanonical source style instead of discarding it", async () => {
    const { source, run } = await fixture();
    const part = source.parts["word/diagrams/style1.xml"]!;
    const modified = {
      ...source,
      parts: {
        ...source.parts,
        [part.path]: {
          ...part,
          data: part.data.replace("Oasis basic", "Custom style"),
        },
      },
    };
    expect(resolveNativeSmartArtRun(modified, run)).toBeDefined();
    expect(resolveConvertibleSmartArt(modified, run)).toBeUndefined();
  });

  it("renders actual imported node labels in Canvas and vector PDF instead of a placeholder", async () => {
    const { doc } = await fixture();
    const state = createEditorStateFromDocument(doc);
    const layout = projectDocumentLayout(doc);
    const block = layout.pages[0]!.blocks[0]!;
    const fillText = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) =>
        key === "fillText"
          ? fillText
          : key === "measureText"
            ? () => ({ width: 8 })
            : key === "font" || key === "fillStyle" || key === "strokeStyle"
              ? ""
              : key === "canvas"
                ? { width: 800, height: 1000 }
                : () => undefined,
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
    const labels = fillText.mock.calls.map((call) => call[0]);
    expect(labels).toEqual(
      expect.arrayContaining(["Headings", "First", "Second", "Third"]),
    );
    expect(labels).not.toContain("Preserved diagram");
    const pdf = await (await exportEditorDocumentToPdfBlob(doc)).arrayBuffer();
    const pages = extractPdfPages(Buffer.from(pdf));
    const text = pages
      .flatMap((p) => p.lines.map((line) => line.text))
      .join(" ");
    for (const label of ["Headings", "First", "Second", "Third", "Neighbor"])
      expect(text).toContain(label);
  }, 20000);
});
