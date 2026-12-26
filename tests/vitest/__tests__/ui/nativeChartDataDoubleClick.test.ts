import { createDefaultSmartArtData } from "@/core/commands/nativeSmartArt.js";
import { describe, expect, it, vi } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
import {
  getDocumentParagraphs,
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorOpaqueRunData,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import { createEditorSurfaceEvents } from "@/app/controllers/useEditorSurfaceEvents.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import { createEditorLogger } from "@/utils/logger.js";

type RunInput = Parameters<typeof createEditorParagraphFromRuns>[0][number];

function buildState(run: RunInput): EditorState {
  const paragraph = createEditorParagraphFromRuns([run, { text: "after" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 2),
      focus: paragraphOffsetToPosition(paragraph, 2),
    },
  };
}

function pointerDown(detail: number): PointerEvent {
  return Object.assign(new Event("pointerdown"), {
    button: 0,
    detail,
    pointerId: 1,
    pointerType: "mouse",
    clientX: 10,
    clientY: 10,
    shiftKey: false,
    altKey: false,
  }) as unknown as PointerEvent;
}

function chartHit(state: EditorState, top = 284, pageIndex = 2): SurfaceHit {
  const paragraph = getParagraphs(state)[0]!;
  return {
    zone: "main",
    paragraphId: paragraph.id,
    paragraphOffset: 0,
    position: paragraphOffsetToPosition(paragraph, 0),
    source: "canvas-layout",
    resolvedFromParagraph: true,
    chart: {
      paragraphId: paragraph.id,
      paragraphOffset: 0,
      startOffset: 0,
      endOffset: 1,
      left: 10,
      top,
      width: 480,
      height: 288,
      pageIndex,
    },
  };
}

function harness(initial: EditorState, hit: SurfaceHit) {
  let current = initial;
  const openNativeChartData = vi.fn();
  const startFloatingChartMove = vi.fn();
  const surface = createEditorSurfaceEvents({
    state: () => current,
    applyState: (next): void => {
      current = next;
    },
    tableResize: { handlePointerDown: () => false },
    imageOps: {
      stopImageDrag: vi.fn(),
      stopImageResize: vi.fn(),
      startImageDrag: vi.fn(),
    },
    chartMoveOps: { startFloatingChartMove },
    clearPendingCaretTextStyle: vi.fn(),
    clearPreferredColumn: vi.fn(),
    resetTransactionGrouping: vi.fn(),
    focusInputAfterPointerSelection: vi.fn(),
    focusInputSync: vi.fn(),
    resolveSurfaceHitAtPoint: () => hit,
    getParagraphById: (doc, id) =>
      getDocumentParagraphs(doc).find((paragraph) => paragraph.id === id),
    openEquationDialog: vi.fn(),
    openNativeChartData,
    logger: createEditorLogger("test"),
  });
  return {
    surface,
    state: (): EditorState => current,
    openNativeChartData,
    startFloatingChartMove,
  };
}

describe("authored native chart double-click opener (OX-021 G)", () => {
  it("selects the chart and opens the data editor on double-click", () => {
    const state = buildState({
      text: "\uFFFC",
      nativeChart: createDefaultNativeChartData({ kind: "barChart" }),
    });
    const h = harness(state, chartHit(state));

    h.surface.handleSurfacePointerDown(pointerDown(1));
    expect(h.openNativeChartData).not.toHaveBeenCalled();
    expect(h.state().selection.anchor.offset).toBe(0);
    expect(h.state().selection.focus.offset).toBe(1);

    h.surface.handleSurfacePointerDown(pointerDown(2));
    expect(h.openNativeChartData).toHaveBeenCalledOnce();
    expect(h.startFloatingChartMove).not.toHaveBeenCalled();
  });

  it("does not open a floating chart's move gesture on double-click", () => {
    const state = buildState({
      text: "\uFFFC",
      nativeChart: createDefaultNativeChartData({ kind: "lineChart" }),
    });
    const hit = chartHit(state);
    hit.chart!.floating = true;
    const h = harness(state, hit);

    h.surface.handleSurfacePointerDown(pointerDown(2));
    expect(h.openNativeChartData).toHaveBeenCalledOnce();
    expect(h.startFloatingChartMove).not.toHaveBeenCalled();
  });

  it("keeps source-backed charts on the existing select/move path", () => {
    const opaque: EditorOpaqueRunData = {
      objectKind: "chart",
      signature: "chart-signature",
      fragmentXml: "<w:drawing/>",
      relationshipIds: ["rId1"],
      placement: "anchor",
      width: 400,
      height: 300,
    };
    const paragraph: EditorParagraphNode = {
      ...createEditorParagraphFromRuns([{ text: "\uFFFC" }]),
      runs: [
        {
          id: "opaque-run",
          text: "\uFFFC",
          kind: "opaque",
          opaque,
        },
      ],
    };
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    const state: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 2),
        focus: paragraphOffsetToPosition(paragraph, 2),
      },
    };
    const hit = chartHit(state);
    hit.chart!.floating = true;
    const h = harness(state, hit);

    h.surface.handleSurfacePointerDown(pointerDown(2));
    expect(h.openNativeChartData).not.toHaveBeenCalled();
    expect(h.startFloatingChartMove).toHaveBeenCalledOnce();
  });
  it("selects a SmartArt object without dispatching chart double-click or chart move", () => {
    const state = buildState({
      text: "\uFFFC",
      nativeSmartArt: createDefaultSmartArtData(),
    });
    const old = chartHit(state);
    const h = harness(state, {
      ...old,
      chart: undefined,
      smartArt: { ...old.chart!, nodeId: "3" },
    });
    h.surface.handleSurfacePointerDown(pointerDown(2));
    expect(h.state().selection.anchor.offset).toBe(0);
    expect(h.state().selection.focus.offset).toBe(1);
    expect(h.state().smartArtNodeSelection?.nodeId).toBe("3");
    expect(h.openNativeChartData).not.toHaveBeenCalled();
    expect(h.startFloatingChartMove).not.toHaveBeenCalled();
  });
});
