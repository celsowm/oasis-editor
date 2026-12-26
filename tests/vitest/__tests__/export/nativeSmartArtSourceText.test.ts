import {
  getSelectedSmartArtNodeId,
  getSelectedSmartArtNodeOrder,
  selectSmartArtNode,
  stepSelectedSmartArtNode,
  normalizeSmartArtNodeSelection,
} from "@/core/commands/nativeSmartArtSelection.js";
import { setSelection } from "@/core/commands/selection.js";
import { computeLayoutInvalidationFromTransaction } from "@/ui/layoutInvalidation.js";
import { createOasisEditorClient } from "@/app/client/OasisEditorClient.js";
import { connectEditorClientHost } from "@/ui/app/connectEditorClientHost.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { drawParagraph } from "@/ui/canvas/canvasParagraphPainter.js";
import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  insertNativeSmartArtAtSelection,
  setNativeSmartArtNodeText,
} from "@/core/commands/nativeSmartArt.js";
import {
  getSelectedImportedSmartArtTextNodes,
  resolveSmartArtTextPreviewSource,
} from "@/core/commands/nativeSmartArtSourceText.js";
import {
  listSourceSmartArtTextNodes,
  planSourceSmartArtTextEdit,
} from "@/ooxml/word/nativeSmartArtTextEdit.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

async function fixture() {
  const authored = insertNativeSmartArtAtSelection(
    createEditorStateFromDocument(
      createEditorDocument([createEditorParagraph("Surrounding text")]),
    ),
    { layout: "orgChart", width: 480, height: 288 },
  );
  const buffer = await exportEditorDocumentToDocx(authored.document);
  const zip = await JSZip.loadAsync(buffer);
  // Exercise CRLF locator coordinates and a namespace alias, without
  // relying on byte offsets from canonical output.
  for (const f of ["word/diagrams/data1.xml", "word/diagrams/drawing1.xml"]) {
    const xml = await zip.file(f)!.async("string");
    zip.file(
      f,
      xml
        .replaceAll("xmlns:a=", "xmlns:drawing=")
        .replaceAll("<a:", "<drawing:")
        .replaceAll("</a:", "</drawing:")
        .replaceAll("><", ">\r\n<"),
    );
    // Inter-element pretty printing would add whitespace in the text elements
    // themselves only where tags touch, never inside the actual labels.
  }
  const input = await zip.generateAsync({ type: "arraybuffer" });
  const doc = await attachDocxSourcePackage(
    await importDocxToEditorDocument(input),
    input,
  );
  const paragraph = getDocumentParagraphs(doc).find((p) =>
    p.runs.some(
      (r) => r.kind === "opaque" && r.opaque.objectKind === "diagram",
    ),
  )!;
  const run = paragraph.runs.find((r) => r.kind === "opaque")!;
  if (run.kind !== "opaque") throw Error("Missing diagram");
  const offset = paragraph.runs
    .slice(0, paragraph.runs.indexOf(run))
    .reduce((sum, r) => sum + r.text.length, 0);
  const state = {
    ...createEditorStateFromDocument(doc),
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, offset),
      focus: paragraphOffsetToPosition(paragraph, offset + 1),
    },
  };
  return { state, run, paragraph, source: doc.sourcePackage!, input };
}
describe("source SmartArt text transactions", () => {
  it("stages multiple labels, previews, exports, and reimports only two exact byte-spliced XML parts", async () => {
    const { state, run, paragraph, source, input } = await fixture();
    const nodes = getSelectedImportedSmartArtTextNodes(state);
    expect(nodes.map((n) => n.text)).toEqual([
      "Headings",
      "First",
      "Second",
      "Third",
    ]);
    const a = nodes[1]!,
      b = nodes[2]!;
    const first = setNativeSmartArtNodeText(state, {
      nodeId: a.id,
      text: "Nó & <A>",
    });
    const edited = setNativeSmartArtNodeText(first, {
      nodeId: b.id,
      text: "Revisão",
    });
    expect(edited.document.nativeSmartArtTextIntent?.edits).toEqual([
      { nodeId: a.id, text: "Nó & <A>" },
      { nodeId: b.id, text: "Revisão" },
    ]);
    expect(state.document.nativeSmartArtTextIntent).toBeUndefined();
    expect(
      computeLayoutInvalidationFromTransaction(state, edited).dirtyParagraphIds,
    ).toContain(paragraph.id);
    expect(
      computeLayoutInvalidationFromTransaction(edited, state).dirtyParagraphIds,
    ).toContain(paragraph.id);
    expect(edited.document.sourcePackage).toBe(source);
    expect(
      cloneEditorState(edited).document.nativeSmartArtTextIntent?.edits,
    ).not.toBe(edited.document.nativeSmartArtTextIntent?.edits);
    expect(
      getSelectedImportedSmartArtTextNodes(edited).map((n) => n.text),
    ).toEqual(["Headings", "Nó & <A>", "Revisão", "Third"]);
    const preview = resolveSmartArtTextPreviewSource(
      edited.document,
      paragraph.id,
      run.opaque,
    );
    expect(
      resolveSmartArtCachedScene(preview, run.opaque)?.shapes.flatMap(
        (s) => s.text?.paragraphs.map((p) => p.text) ?? [],
      ),
    ).toContain("Nó & <A>");
    const block = projectDocumentLayout(edited.document).pages[0]!.blocks[0]!;
    const fillText = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) =>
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
      edited,
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    expect(fillText.mock.calls.map((c) => c[0])).toContain("Nó & <A>");
    const pdf = Buffer.from(
      await (
        await exportEditorDocumentToPdfBlob(edited.document)
      ).arrayBuffer(),
    );
    const printed = extractPdfPages(pdf)
      .flatMap((p) => p.lines.map((l) => l.text))
      .join(" ");
    expect(printed).toContain("Nó & <A>");
    expect(printed).toContain("Revisão");
    const output = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const zip = await JSZip.loadAsync(output),
      original = await JSZip.loadAsync(input);
    for (const f of ["data", "drawing", "layout", "style", "colors"]) {
      const path = `word/diagrams/${f}1.xml`,
        before = await original.file(path)!.async("string");
      const expected =
        f === "data" || f === "drawing"
          ? before
              .replace(">First<", ">Nó &amp; &lt;A&gt;<")
              .replace(">Second<", ">Revisão<")
          : before;
      expect(await zip.file(path)!.async("string")).toBe(expected);
      expect(source.parts[path]!.data).toBe(before);
    }
    const reimported = await attachDocxSourcePackage(
      await importDocxToEditorDocument(output),
      output,
    );
    const newRun = getDocumentParagraphs(reimported)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque")!;
    if (newRun.kind !== "opaque")
      throw Error("Expected original source-backed diagram");
    expect(
      listSourceSmartArtTextNodes(reimported.sourcePackage, newRun.opaque).map(
        (n) => n.text,
      ),
    ).toContain("Nó & <A>");
    expect(
      setNativeSmartArtNodeText(edited, { nodeId: a.id, text: "Nó & <A>" }),
    ).toBe(edited);
    const reverted = setNativeSmartArtNodeText(
      setNativeSmartArtNodeText(edited, { nodeId: a.id, text: a.text }),
      { nodeId: b.id, text: b.text },
    );
    expect(reverted.document.nativeSmartArtTextIntent).toBeUndefined();
  }, 20000);

  it("selects and highlights imported nodes transiently, steps by keyboard order and isolates editor instances", async () => {
    const { state, paragraph } = await fixture();
    const other = cloneEditorState(state);
    const order = getSelectedSmartArtNodeOrder(state);
    expect(order).toHaveLength(4);
    const entered = stepSelectedSmartArtNode(state, 1);
    expect(getSelectedSmartArtNodeId(entered)).toBe(order[0]);
    expect(entered.document).toBe(state.document);
    const selected = stepSelectedSmartArtNode(entered, 1);
    expect(getSelectedSmartArtNodeId(selected)).toBe(order[1]);
    expect(getSelectedSmartArtNodeId(other)).toBeUndefined();
    expect(selected.document).toBe(state.document);
    expect(computeLayoutInvalidationFromTransaction(state, selected)).toEqual(
      {},
    );
    expect(selectSmartArtNode(selected, "unowned")).toBe(selected);
    const edited = setNativeSmartArtNodeText(selected, {
      nodeId: order[1]!,
      text: "Clique",
    });
    expect(getSelectedSmartArtNodeId(edited)).toBe(order[1]);
    const block = projectDocumentLayout(edited.document).pages[0]!.blocks[0]!;
    const strokeColors: string[] = [];
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_t, key) =>
        key === "measureText"
          ? () => ({ width: 8 })
          : key === "font" || key === "fillStyle" || key === "strokeStyle"
            ? ""
            : key === "canvas"
              ? { width: 800, height: 1000 }
              : () => undefined,
      set: (_t, key, value) => {
        if (key === "strokeStyle") strokeColors.push(value as string);
        return true;
      },
    });
    drawParagraph(
      ctx,
      block.sourceBlock as never,
      block.layout!.lines,
      edited,
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    expect(strokeColors.filter((c) => c === "#f59e0b")).toHaveLength(1);
    strokeColors.length = 0;
    drawParagraph(
      ctx,
      block.sourceBlock as never,
      block.layout!.lines,
      { ...edited, smartArtNodeSelection: undefined },
      100,
      0,
      () => undefined,
      {} as never,
      0,
    );
    expect(strokeColors).not.toContain("#f59e0b");
    expect(
      getSelectedSmartArtNodeId(selectSmartArtNode(edited, undefined)),
    ).toBeUndefined();
    const pos = paragraphOffsetToPosition(paragraph, 0);
    expect(
      getSelectedSmartArtNodeId(
        setSelection(edited, { anchor: pos, focus: pos }),
      ),
    ).toBeUndefined();
    expect(
      normalizeSmartArtNodeSelection({ ...edited, trackChangesEnabled: true })
        .smartArtNodeSelection,
    ).toBeUndefined();
  });

  it("tracks a source-only change through immutable history and the document dirty fingerprint", async () => {
    const { state: original, run, source } = await fixture();
    let state = original;
    const node = listSourceSmartArtTextNodes(source, run.opaque)[0]!;
    const client = createOasisEditorClient();
    connectEditorClientHost(client, {
      runtimeReady: () => false,
      runtimeEditor: () => ({}) as never,
      getStateSnapshot: () => state,
      cloneState: cloneEditorState,
      applyState: (next) => {
        state = next;
      },
      resetEditorChromeState: vi.fn(),
      focusInput: vi.fn(),
      setFocused: vi.fn(),
      clearHistory: vi.fn(),
      getPersistence: () => ({ saveDocument: vi.fn() }),
      docIO: {
        handleImportFile: vi.fn(),
        handleExportDocx: vi.fn(),
        handleExportPdf: vi.fn(),
        exportDocxBlob: vi.fn(),
        exportPdfBlob: vi.fn(),
      },
    });
    client.document.markClean();
    state = setNativeSmartArtNodeText(state, { nodeId: node.id, text: "" });
    expect(state.document.nativeSmartArtTextIntent?.edits[0]?.text).toBe("");
    client.emit("change", cloneEditorState(state));
    expect(client.document.isDirty()).toBe(true);
    const edited = state;
    state = original;
    client.emit("change", cloneEditorState(state));
    expect(client.document.isDirty()).toBe(false);
    state = edited;
    client.emit("change", cloneEditorState(state));
    expect(client.document.isDirty()).toBe(true);
  });
  it("rejects invalid edits, stale cache, duplicated mappings and shared relationships", async () => {
    const { state, run, source } = await fixture();
    const node = listSourceSmartArtTextNodes(source, run.opaque)[1]!;
    for (const text of [
      " leading",
      "bad\nline",
      "bad\u0000",
      "\ud800",
      "x".repeat(4097),
    ])
      expect(setNativeSmartArtNodeText(state, { nodeId: node.id, text })).toBe(
        state,
      );
    expect(
      setNativeSmartArtNodeText(
        { ...state, trackChangesEnabled: true },
        { nodeId: node.id, text: "changed" },
      ).document,
    ).toBe(state.document);
    expect(
      planSourceSmartArtTextEdit(source, run.opaque, [
        { nodeId: node.id, text: "A" },
        { nodeId: node.id, text: "B" },
      ]).kind,
    ).toBe("unsupported");
    expect(
      planSourceSmartArtTextEdit(source, run.opaque, [
        { nodeId: node.id, text: "Astral 😀 & <" },
      ]).kind,
    ).toBe("planned");
    const stale = structuredClone(source);
    stale.parts["word/diagrams/drawing1.xml"]!.data = stale.parts[
      "word/diagrams/drawing1.xml"
    ]!.data.replace(">First<", ">Different<");
    expect(
      planSourceSmartArtTextEdit(stale, run.opaque, [
        { nodeId: node.id, text: "changed" },
      ]).kind,
    ).toBe("unsupported");
    const duplicate = structuredClone(source);
    const data = duplicate.parts["word/diagrams/data1.xml"]!;
    const edge = Array.from(data.data.matchAll(/<dgm:cxn\b[^>]*\/>/g))
      .map((m) => m[0])
      .find(
        (e) => e.includes('type="presOf"') && e.includes(`srcId="${node.id}"`),
      )!;
    expect(edge).toBeTruthy();
    data.data = data.data.replace(
      edge,
      edge + edge.replace(/modelId="[^"]+"/, 'modelId="99999"'),
    );
    expect(
      planSourceSmartArtTextEdit(duplicate, run.opaque, [
        { nodeId: node.id, text: "changed" },
      ]).kind,
    ).toBe("unsupported");
    const shared = structuredClone(source);
    const owner = shared.parts[shared.mainDocumentPart]!;
    const rel = owner.relationships!.find((r) =>
      r.type.endsWith("/diagramDrawing"),
    )!;
    owner.relationships!.push({ ...rel, id: "rIdSharedCache" });
    expect(
      planSourceSmartArtTextEdit(shared, run.opaque, [
        { nodeId: node.id, text: "changed" },
      ]).kind,
    ).toBe("unsupported");
    const changed = setNativeSmartArtNodeText(state, {
      nodeId: node.id,
      text: "changed",
    });
    expect(changed.document.nativeSmartArtTextIntent).toBeDefined();
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...changed.document,
        nativeSmartArtTextIntent: {
          ...changed.document.nativeSmartArtTextIntent!,
          runId: "forged",
        },
      }),
    ).rejects.toThrow();
  });
});
