import { createNativeSmartArtResizeAdapter } from "@/app/controllers/nativeSmartArtResizeAdapter.js";
import { describe, expect, it, vi } from "vitest";
import { createOasisEditorClient } from "@/app/client/OasisEditorClient.js";
import { createEditorStateFromParagraphRuns } from "@/core/editorState.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import { connectEditorClientHost } from "@/ui/app/connectEditorClientHost.js";
import {
  insertNativeSmartArtAtSelection,
  resizeSelectedNativeSmartArtTo,
  removeNativeSmartArtNode,
  setNativeSmartArtNodeText,
} from "@/core/commands/nativeSmartArt.js";
import {
  getSelectedAuthoredSmartArt,
  selectSmartArtNode,
  getSelectedSmartArtNodeId,
  normalizeSmartArtNodeSelection,
} from "@/core/commands/nativeSmartArtSelection.js";
import { computeLayoutInvalidationFromTransaction } from "@/ui/layoutInvalidation.js";
import { collectInlineSmartArtPlacements } from "@/ui/canvas/canvasSmartArtPlacements.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";

function selectedState() {
  const state = insertNativeSmartArtAtSelection(
    createEditorStateFromParagraphRuns([[{ text: "Neighbor" }]]),
    { width: 320, height: 180 },
  );
  const p = getParagraphs(state)[0]!;
  let offset = 0;
  for (const run of p.runs) {
    if (run.kind === "nativeSmartArt") break;
    offset += run.text.length;
  }
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(p, offset),
      focus: paragraphOffsetToPosition(p, offset + 1),
    },
  };
}

describe("SmartArt transaction invalidation", () => {
  it("invalidates the cached paragraph when editing nodes or resizing", () => {
    const prev = selectedState();
    const id = getParagraphs(prev)[0]!.id;
    const edit = setNativeSmartArtNodeText(prev, {
      nodeId: "1",
      text: "Diretoria",
    });
    expect(
      computeLayoutInvalidationFromTransaction(prev, edit).dirtyParagraphIds,
    ).toContain(id);
    const resize = resizeSelectedNativeSmartArtTo(edit, {
      width: 420,
      height: 200,
    });
    expect(
      computeLayoutInvalidationFromTransaction(edit, resize).dirtyParagraphIds,
    ).toContain(id);
    expect(
      resizeSelectedNativeSmartArtTo(resize, { width: -1, height: 200 }),
    ).toBe(resize);
    const obj = getSelectedAuthoredSmartArt(resize)?.run;
    expect(obj?.kind === "nativeSmartArt" && obj.nativeSmartArt.width).toBe(
      420,
    );
    const layout = projectDocumentLayout(resize.document);
    const block = layout.pages[0]!.blocks[0]!;
    const [placement] = collectInlineSmartArtPlacements({
      lines: block.layout!.lines,
      paragraphId: id,
      pageIndex: 0,
      zone: "main",
      originLeft: 100,
      originTop: 120,
    });
    expect(placement).toMatchObject({
      kind: "smartArt",
      width: 420,
      height: 200,
    });
  });

  it("marks a text-only node edit dirty and restores clean on undo", () => {
    let state = selectedState();
    const original = state;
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
    state = setNativeSmartArtNodeText(state, {
      nodeId: "1",
      text: "Diretoria",
    });
    client.emit("change", cloneEditorState(state));
    expect(client.document.isDirty()).toBe(true);
    state = original;
    client.emit("change", cloneEditorState(state));
    expect(client.document.isDirty()).toBe(false);
  });
  it("the shared gesture resize adapter commits the selected SmartArt only", () => {
    const state = selectedState();
    const adapter = createNativeSmartArtResizeAdapter(() => 600);
    expect(adapter.getSelected(state)).toEqual({ width: 320, height: 180 });
    expect(adapter.canPreviewResize?.(state, 4097, 180)).toBe(false);
    const next = adapter.applyResize(state, 400, 220, "se", undefined, {
      width: 80,
      height: 40,
    });
    expect(adapter.getSelected(next)).toEqual({ width: 400, height: 220 });
    expect(adapter.getSelected(state)).toEqual({ width: 320, height: 180 });
  });
  it("selects a node without changing the document and clears stale selection after removal", () => {
    const base = selectedState();
    const node = selectSmartArtNode(base, "3");
    expect(node.document).toBe(base.document);
    expect(getSelectedSmartArtNodeId(node)).toBe("3");
    expect(computeLayoutInvalidationFromTransaction(base, node)).toEqual({});
    expect(selectSmartArtNode(node, "bogus")).toBe(node);
    const cleared = normalizeSmartArtNodeSelection(
      removeNativeSmartArtNode(node, "3"),
    );
    expect(cleared.smartArtNodeSelection).toBeUndefined();
    expect(
      selectSmartArtNode(node, undefined).smartArtNodeSelection,
    ).toBeUndefined();
  });
});
