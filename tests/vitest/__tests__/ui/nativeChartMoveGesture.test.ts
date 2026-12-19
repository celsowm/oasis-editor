/**
 * OX-021 E4c3b: press-and-move for a floating native chart. Moves record
 * only the editor-scoped preview delta; pointerup commits the source-backed
 * anchor move exactly once with one history entry; Escape cancels with no
 * canonical write. The E4c3a planner owns the source-mutation semantics;
 * this covers the gesture contract around it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditorDocument, createEditorStateFromDocument } from "@/core/editorState.js";
import { getDocumentParagraphs, type EditorOpaqueRunData, type EditorState } from "@/core/model.js";
import { createEditorLogger } from "@/utils/logger.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createDragPreviewStore, type DragPreviewStore } from "@/ui/canvas/dragPreview.js";
import { createFloatingChartMove } from "@/app/controllers/useEditorFloatingChartMove.js";

const moveChartMock = vi.hoisted(() => vi.fn());
vi.mock("@/core/commands/nativeChartAnchor.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/commands/nativeChartAnchor.js")>();
  return { ...actual, moveSelectedNativeChart: moveChartMock };
});
const readAnchorMock = vi.hoisted(() => vi.fn());
vi.mock("@/ooxml/word/nativeChartAnchor.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ooxml/word/nativeChartAnchor.js")>();
  return { ...actual, readNativeChartAnchor: readAnchorMock };
});

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const fragmentXml = `<w:drawing xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:c="${C}" xmlns:r="${R}"><wp:anchor distT="0" distR="0" distB="0" distL="0" simplePos="0" relativeHeight="4" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>508000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="margin"><wp:posOffset>254000</wp:posOffset></wp:positionV><wp:wrapNone/><wp:extent cx="3810000" cy="2857500"/><wp:docPr id="1" name="Chart"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${C}"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:anchor></w:drawing>`;

function anchoredState() {
  const opaque: EditorOpaqueRunData = {
    objectKind: "chart", signature: "chart-signature", fragmentXml,
    relationshipIds: ["rId1"], placement: "anchor", width: 400, height: 300,
  };
  const paragraph = {
    id: "p-chart", type: "paragraph" as const,
    runs: [{ id: "r-chart", kind: "opaque" as const, text: "\uFFFC", opaque }],
  };
  const state = createEditorStateFromDocument(createEditorDocument([paragraph]));
  readAnchorMock.mockReturnValue({
    horizontal: "page", vertical: "margin", x: 40, y: 20, wrap: "front",
    relativeHeight: 4, distances: { top: 0, right: 0, bottom: 0, left: 0 },
    locked: false, allowOverlap: true,
  });
  moveChartMock.mockImplementation((current: EditorState, x: number, y: number) => ({
    ...current,
    document: {
      ...current.document,
      nativeChartAnchorIntent: {
        ownerPath: "word/document.xml", ordinal: 0, signature: opaque.signature,
        paragraphId: paragraph.id, runId: "r-chart",
        placement: {
          horizontal: "page", vertical: "margin", x, y, wrap: "front",
          relativeHeight: 4, distances: { top: 0, right: 0, bottom: 0, left: 0 },
          locked: false, allowOverlap: true,
        },
      },
    },
  }));
  return { state, fragmentXml, paragraphId: paragraph.id };
}

function pointerEvent(type: string, x: number, y: number): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId: 1,
    clientX: x,
    clientY: y,
    button: 0,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function harness(initial: EditorState, store: DragPreviewStore) {
  let current = initial;
  let writes = 0;
  let history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const ops = createFloatingChartMove({
    state: (): EditorState => current,
    cloneState: (state): EditorState => state,
    applyState: (next): void => {
      writes += 1;
      current = next;
    },
    updateHistoryState: (updater): void => {
      history = updater(history);
    },
    dragPreviewStore: store,
    zoomFactor: () => 1,
    isReadOnly: (): boolean => false,
    focusInput: (): void => undefined,
    logger: createEditorLogger("test"),
  });
  return {
    ops,
    state: (): EditorState => current,
    writes: (): number => writes,
    history: (): EditorHistoryState => history,
  };
}

afterEach(() => {
  window.dispatchEvent(pointerEvent("pointerup", 0, 0));
});

describe("floating chart move gesture (OX-021 E4c3b)", () => {
  it("previews through the store and commits one source-backed move on pointerup", () => {
    const { state, fragmentXml, paragraphId } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      paragraphId,
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );

    window.dispatchEvent(pointerEvent("pointermove", 102, 101));
    // Below the drag threshold the press is still a click.
    expect(store.get()).toBeNull();
    window.dispatchEvent(pointerEvent("pointermove", 170, 150));

    // No canonical writes while the preview carries the total.
    expect(h.writes()).toBe(0);
    expect(store.get()).toEqual({
      paragraphId,
      startOffset: 0,
      dx: 70,
      dy: 50,
    });
    expect(h.history().undoStack).toHaveLength(0);

    window.dispatchEvent(pointerEvent("pointerup", 170, 150));
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(1);
    expect(h.history().undoStack).toHaveLength(1);
    expect(h.history().redoStack).toHaveLength(0);
    const intent = h.state().document.nativeChartAnchorIntent;
    expect(intent?.placement).toMatchObject({ x: 110, y: 70 });
    expect(moveChartMock).toHaveBeenCalledWith(state, 110, 70);
    // The staged move never mutates the original run fragment.
    const paragraph = getDocumentParagraphs(h.state().document).find((candidate) =>
      candidate.id === paragraphId,
    );
    const opaque = paragraph?.runs.find((candidate) => candidate.kind === "opaque");
    if (!opaque || opaque.kind !== "opaque") throw Error("Expected opaque run");
    expect(opaque.opaque.fragmentXml).toBe(fragmentXml);
  });

  it("cancels on Escape without canonical writes", () => {
    const { state, paragraphId } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      paragraphId,
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 180, 160));
    expect(store.get()).not.toBeNull();

    window.dispatchEvent(
      Object.assign(new Event("keydown"), { key: "Escape" }),
    );
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.history().undoStack).toHaveLength(0);
    expect(h.state()).toBe(state);
    expect(h.ops.isMoving()).toBe(false);
  });

  it("cancels on pointercancel without canonical writes", () => {
    const { state, paragraphId } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      paragraphId,
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 180, 160));
    window.dispatchEvent(pointerEvent("pointercancel", 180, 160));
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.history().undoStack).toHaveLength(0);
    expect(h.ops.isMoving()).toBe(false);
  });

  it("cancels on window blur without canonical writes", () => {
    const { state, paragraphId } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      paragraphId,
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 180, 160));
    window.dispatchEvent(new Event("blur"));
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.history().undoStack).toHaveLength(0);
    expect(h.ops.isMoving()).toBe(false);
  });

  it("treats a press without movement as a click and opens no history entry", () => {
    const { state, paragraphId } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      paragraphId,
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 101, 101));
    window.dispatchEvent(pointerEvent("pointerup", 101, 101));
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.history().undoStack).toHaveLength(0);
  });

  it("rejects a press on a paragraph without an anchored chart run", () => {
    const { state } = anchoredState();
    const store = createDragPreviewStore();
    const h = harness(state, store);
    h.ops.startFloatingChartMove(
      "missing",
      0,
      pointerEvent("pointerdown", 100, 100) as PointerEvent & {
        currentTarget: HTMLElement;
      },
    );
    window.dispatchEvent(pointerEvent("pointermove", 180, 160));
    window.dispatchEvent(pointerEvent("pointerup", 180, 160));
    expect(store.get()).toBeNull();
    expect(h.writes()).toBe(0);
    expect(h.ops.isMoving()).toBe(false);
  });
});