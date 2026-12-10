/**
 * OT-00 baseline characterization for the Object Transform 2.0 plan.
 *
 * `it.fails` marks the desired invariant the current UI/layout path does not
 * satisfy; the marker is removed when the corresponding phase fixes it.
 * See docs/object-transform-implementation-evidence.md.
 */

import { describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorState,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { createRotateSession } from "@/app/controllers/createRotateSession.js";
import { floatingDragPreview } from "@/ui/canvas/dragPreview.js";
import { getSelectedImageRotation } from "@/core/commands/image.js";
import { ResizeHandlesOverlay } from "@/ui/overlays/ResizeHandlesOverlay.js";
import { EditorDragLayers } from "@/ui/app/EditorDragLayers.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/CanvasLayoutSnapshot.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createEditorLogger } from "@/utils/logger.js";
import { cursorForHandle } from "@/core/geometry/objectResize.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";

function pointerEvent(
  type: string,
  point: { x: number; y: number },
): PointerEvent {
  return Object.assign(new Event(type), {
    pointerId: 1,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
  }) as unknown as PointerEvent;
}

function buildImageState(image: EditorImageRunData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

const baseImage: EditorImageRunData = {
  src: "asset:1",
  width: 200,
  height: 100,
};

function mountOverlay(): {
  overlay: HTMLDivElement;
  handle: HTMLButtonElement;
} {
  const overlay = document.createElement("div");
  overlay.className = "oasis-editor-selection-overlay";
  const handle = document.createElement("button");
  overlay.appendChild(handle);
  document.body.appendChild(overlay);
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 100,
    height: 100,
    right: 100,
    bottom: 100,
    toJSON: (): Record<string, number> => ({}),
  } as DOMRect);
  return { overlay, handle };
}

function startEvent(
  target: HTMLElement,
  point: { x: number; y: number },
): PointerEvent & { currentTarget: HTMLElement } {
  // `currentTarget` is a getter on Event, so build a plain event-shaped object.
  return {
    pointerId: 1,
    clientX: point.x,
    clientY: point.y,
    shiftKey: false,
    currentTarget: target,
    preventDefault: (): void => undefined,
    stopPropagation: (): void => undefined,
  } as unknown as PointerEvent & { currentTarget: HTMLElement };
}

function rotationHarness(state: EditorState): {
  session: ReturnType<typeof createRotateSession>;
  rotations: number[];
  history: EditorHistoryState;
} {
  const rotations: number[] = [];
  const history: EditorHistoryState = {
    undoStack: [],
    redoStack: [],
    lastTransactionMeta: null,
  };
  const session = createRotateSession(
    {
      label: "image",
      getRotation: (current): number => getSelectedImageRotation(current),
      applyRotate: (current, rotation): EditorState => {
        rotations.push(rotation);
        return current;
      },
    },
    {
      state,
      applyState: (): void => undefined,
      updateHistoryState: (updater): void => {
        Object.assign(history, updater(history));
      },
      cloneState: (source): EditorState => source,
      focusInput: (): void => undefined,
      logger: createEditorLogger("test"),
    },
  );
  return { session, rotations, history };
}

describe("OT-B04 rotation gesture (fixed in OT-03)", () => {
  it("cancels without pushing an undo entry", () => {
    const state = buildImageState({ ...baseImage, rotation: 30 });
    const paragraphId = getParagraphs(state)[0]!.id;
    const { session, history } = rotationHarness(state);
    const { handle } = mountOverlay();

    session.start(paragraphId, 0, startEvent(handle, { x: 50, y: 0 }), state);
    window.dispatchEvent(pointerEvent("pointermove", { x: 60, y: 0 }));
    window.dispatchEvent(pointerEvent("pointercancel", { x: 60, y: 0 }));

    expect(history.undoStack).toHaveLength(0);
    session.stop();
  });

  it("starts from the current angle instead of the pointer bearing", () => {
    const state = buildImageState({ ...baseImage, rotation: 30 });
    const paragraphId = getParagraphs(state)[0]!.id;
    const { session, rotations } = rotationHarness(state);
    const { handle } = mountOverlay();

    // Knob sits due north of the center; pressing it and not moving must keep
    // the object at its 30° rotation, not jump to the absolute bearing (0°).
    session.start(paragraphId, 0, startEvent(handle, { x: 50, y: 0 }), state);
    window.dispatchEvent(pointerEvent("pointermove", { x: 50, y: 0 }));

    // Under the transient preview the solved rotation is in the store, and
    // it must still be the carried 30° (no jump to the absolute bearing).
    expect(floatingDragPreview()?.rotation).toBeCloseTo(30, 6);
    expect(rotations).toHaveLength(0);
    session.stop();
  });
});

describe("OT-B01 resize cursors follow the rotated frame (fixed in OT-02)", () => {
  it("rotates the handle cursor with the frame", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        ResizeHandlesOverlay({
          box: () => ({ left: 0, top: 0, width: 200, height: 100 }),
          readOnly: false,
          variantClass: "oasis-editor-image-selection",
          rotation: () => 90,
          onResizeStart: (): void => undefined,
        }),
      host,
    );
    const frameAt90: ObjectFrame = {
      center: { x: 100, y: 50 },
      width: 200,
      height: 100,
      rotationDeg: 90,
    };
    const east = host.querySelector(
      '[data-direction="e"]',
    ) as HTMLElement | null;
    expect(east).not.toBeNull();
    expect(east!.style.cursor).toBe(cursorForHandle(frameAt90, "e"));
    dispose();
  });
});

describe("OT-B05 drag ghost keeps the object rotation (fixed in OT-03)", () => {
  it("applies the dragged image rotation to the ghost", () => {
    const state = buildImageState(baseImage);
    const host = document.createElement("div");
    const props = {
      state,
      surfaceRef: undefined,
      documentLayout: () => ({}),
      snapshotProvider: {},
      tableResize: { resizing: () => false },
      tableCornerResize: { previewRect: () => undefined },
      imageOps: {
        dragging: () => true,
        snapGuides: () => null,
        dropTargetPos: () => undefined,
        mousePos: () => ({ x: 50, y: 50 }),
        draggedImageInfo: () => ({
          paragraphId: "p1",
          paragraphOffset: 0,
          src: "asset:1",
          width: 100,
          height: 50,
          offsetX: 10,
          offsetY: 10,
          rotation: 30,
        }),
      },
      tableDrag: { dragging: () => false },
      textDrag: { dragging: () => false },
    } as unknown as Parameters<typeof EditorDragLayers>[0];

    const dispose = render(() => EditorDragLayers(props), host);
    const ghost = host.querySelector(
      ".oasis-editor-image-ghost",
    ) as HTMLElement | null;
    expect(ghost).not.toBeNull();
    expect(ghost!.style.transform).toContain("rotate(30deg)");
    dispose();
  });
});

describe("OT-B08 repeated page instances resolve by identity (fixed in OT-02)", () => {
  it("selects the instance indicated by the visual hint", () => {
    const state = buildImageState(baseImage);
    const paragraph = getParagraphs(state)[0]!;
    const snapshotParagraph: CanvasSnapshotParagraph = {
      paragraph,
      paragraphId: paragraph.id,
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 1,
      startOffset: 0,
      endOffset: 5,
      textLength: 5,
      left: 100,
      top: 500,
      width: 200,
      height: 100,
      lines: [
        {
          startOffset: 0,
          endOffset: 5,
          top: 500,
          height: 20,
          slots: [
            { offset: 0, left: 100, top: 500, height: 20 },
            { offset: 1, left: 112, top: 500, height: 20 },
          ],
        },
      ],
    };
    const instance = {
      paragraphId: paragraph.id,
      paragraphIndex: 0,
      zone: "main" as const,
      startOffset: 0,
      endOffset: 1,
      left: 100,
      width: 200,
      height: 100,
      rotation: 0,
    };
    const snapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
      pages: [],
      paragraphs: [snapshotParagraph],
      paragraphsById: new Map([[paragraph.id, [snapshotParagraph]]]),
      inlineImages: [],
      floatingImages: [
        { ...instance, pageIndex: 0, top: 100 },
        { ...instance, pageIndex: 1, top: 500 },
      ],
      inlineTextBoxes: [],
      floatingTextBoxes: [],
      floatingTables: [],
      unsupportedRegions: [],
    } as unknown as CanvasLayoutSnapshot;

    const geometry = computeCanvasSelectionGeometry(snapshot, state, {
      paragraphId: paragraph.id,
      offset: 0,
      top: 500,
      pageIndex: 1,
    });
    expect(geometry.selectedImageBox?.top).toBe(500);
  });
});
