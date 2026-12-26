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
  setNativeSmartArtPalette,
  resetNativeSmartArtFormatting,
  moveNativeSmartArtNode,
  promoteNativeSmartArtNode,
  demoteNativeSmartArtNode,
} from "@/core/commands/nativeSmartArt.js";
import {
  getSelectedAuthoredSmartArt,
  selectSmartArtNode,
  getSelectedSmartArtNodeId,
  getSelectedSmartArtNodeOrder,
  normalizeSmartArtNodeSelection,
} from "@/core/commands/nativeSmartArtSelection.js";
import { useEditorTransactions } from "@/ui/app/useEditorTransactions.js";
import { takeEditorRedoStep, takeEditorUndoStep } from "@/ui/editorHistory.js";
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
  it("moves a subtree, preserves inner selection, invalidates layout, and undo/redo restores the order", () => {
    let state = selectSmartArtNode(selectedState(), "3");
    const initial = state;
    const tx = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: cloneEditorState,
      applyLayoutInvalidation: () => {},
    });
    tx.applyTransactionalState((s) =>
      moveNativeSmartArtNode(s, { nodeId: "3", direction: "up" }),
    );
    expect(getSelectedSmartArtNodeOrder(state)).toEqual(["1", "3", "2", "4"]);
    expect(getSelectedSmartArtNodeId(state)).toBe("3");
    expect(tx.getHistoryState().undoStack).toHaveLength(1);
    expect(
      computeLayoutInvalidationFromTransaction(initial, state)
        .dirtyParagraphIds,
    ).toContain(getParagraphs(state)[0]!.id);
    tx.applyTransactionalState((s) =>
      moveNativeSmartArtNode(s, { nodeId: "3", direction: "up" }),
    );
    expect(tx.getHistoryState().undoStack).toHaveLength(1);
    const undo = takeEditorUndoStep(tx.getHistoryState(), state)!;
    expect(getSelectedSmartArtNodeOrder(undo.nextState)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    expect(getSelectedSmartArtNodeOrder(redo.nextState)).toEqual([
      "1",
      "3",
      "2",
      "4",
    ]);
  });
  it("promotes and demotes across root level with no mutation on invalid directions", () => {
    const before = selectSmartArtNode(selectedState(), "2");
    const promoted = promoteNativeSmartArtNode(before, "2");
    const run = getSelectedAuthoredSmartArt(promoted)?.run;
    if (run?.kind !== "nativeSmartArt") throw Error("Missing authored run");
    expect(run.nativeSmartArt.model.roots).toEqual(["1", "2"]);
    expect(getSelectedSmartArtNodeId(promoted)).toBe("2");
    const moved = moveNativeSmartArtNode(promoted, {
      nodeId: "2",
      direction: "up",
    });
    const demoted = demoteNativeSmartArtNode(moved, "1");
    const result = getSelectedAuthoredSmartArt(demoted)?.run;
    if (result?.kind !== "nativeSmartArt") throw Error("Missing authored run");
    expect(result.nativeSmartArt.model.roots).toEqual(["2"]);
    expect(result.nativeSmartArt.model.nodes.get("2")?.children).toEqual(["1"]);
    expect(result.nativeSmartArt.model.nodes.get("1")?.children).toEqual([
      "3",
      "4",
    ]);
    expect(
      moveNativeSmartArtNode(demoted, {
        nodeId: "2",
        direction: "bogus" as never,
      }),
    ).toBe(demoted);
  });

  it("changes only authored paint, invalidates the layout and has one undo/redo step", () => {
    let state = selectSmartArtNode(selectedState(), "3");
    const original = state;
    const model = (s: typeof state) => {
      const run = getSelectedAuthoredSmartArt(s)?.run;
      if (run?.kind !== "nativeSmartArt") throw Error("Missing authored run");
      return run.nativeSmartArt;
    };
    const tx = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: cloneEditorState,
      applyLayoutInvalidation: () => {},
    });
    tx.applyTransactionalState((s) =>
      setNativeSmartArtPalette(s, { palette: "blue" }),
    );
    expect(tx.getHistoryState().undoStack).toHaveLength(0);
    tx.applyTransactionalState((s) =>
      setNativeSmartArtPalette(s, { palette: "teal" }),
    );
    expect(tx.getHistoryState().undoStack).toHaveLength(1);
    expect(model(state)).toEqual({
      ...model(original),
      model: { ...model(original).model, palette: "teal" },
    });
    expect(getSelectedSmartArtNodeId(state)).toBe("3");
    expect(
      computeLayoutInvalidationFromTransaction(original, state)
        .dirtyParagraphIds,
    ).toContain(getParagraphs(state)[0]!.id);
    expect(setNativeSmartArtPalette(state, { palette: "teal" })).toBe(state);
    expect(
      setNativeSmartArtPalette(state, { palette: "__proto__" as never }),
    ).toBe(state);
    expect(model(cloneEditorState(state)).model.palette).toBe("teal");
    const undo = takeEditorUndoStep(tx.getHistoryState(), state)!;
    expect(model(undo.nextState)).toEqual(model(original));
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    expect(model(redo.nextState).model.palette).toBe("teal");
    state = redo.nextState;
    tx.applyTransactionalState(resetNativeSmartArtFormatting);
    expect(model(state)).toEqual(model(original));
    expect(getSelectedSmartArtNodeId(state)).toBe("3");
    expect(resetNativeSmartArtFormatting(state)).toBe(state);
    const undoReset = takeEditorUndoStep(tx.getHistoryState(), state)!;
    expect(model(undoReset.nextState).model.palette).toBe("teal");
  });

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

  it.each(["text", "palette"])(
    "marks a %s edit dirty and restores clean on undo",
    (kind) => {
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
      state =
        kind === "text"
          ? setNativeSmartArtNodeText(state, {
              nodeId: "1",
              text: "Diretoria",
            })
          : setNativeSmartArtPalette(state, { palette: "purple" });
      client.emit("change", cloneEditorState(state));
      expect(client.document.isDirty()).toBe(true);
      state = original;
      client.emit("change", cloneEditorState(state));
      expect(client.document.isDirty()).toBe(false);
    },
  );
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
