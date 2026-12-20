/**
 * OT-02: the selection overlay and the canvas selection geometry read the same
 * canonical frame, and repeated object instances resolve by identity.
 */
import { describe, expect, it } from "vitest";
import { render } from "solid-js/web";
import { ResizeHandlesOverlay } from "@/ui/overlays/ResizeHandlesOverlay.js";
import { FloatingAnchorMarkerOverlay } from "@/ui/overlays/FloatingAnchorMarkerOverlay.js";
import { selectionOverlayFrame } from "@/ui/overlays/selectionOverlayFrame.js";
import { cursorForHandle } from "@/core/geometry/objectResize.js";
import {
  frameBounds,
  RESIZE_HANDLE_DIRECTIONS,
  type ResizeHandleDirection,
} from "@/core/geometry/objectTransform.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";

const BOX = { left: 40, top: 80, width: 200, height: 100 };

function mountOverlay(
  rotation: number,
  variantClass = "image",
): {
  host: HTMLElement;
  dispose: () => void;
} {
  const host = document.createElement("div");
  const dispose = render(
    () =>
      ResizeHandlesOverlay({
        box: () => BOX,
        readOnly: false,
        variantClass,
        rotation: () => rotation,
        onResizeStart: (): void => undefined,
        onRotateStart: (): void => undefined,
      }),
    host,
  );
  return { host, dispose };
}

describe("selection overlay frame adapter", () => {
  it("reproduces the unrotated box and its center", () => {
    const frame = selectionOverlayFrame(BOX);
    expect(frame.center).toEqual({ x: 140, y: 130 });
    expect(frameBounds(frame)).toEqual({
      left: BOX.left,
      top: BOX.top,
      width: BOX.width,
      height: BOX.height,
    });
  });

  it("keeps the painted center fixed while rotating, like the CSS overlay", () => {
    for (const angle of [15, 45, 90, 180, 359.9]) {
      const frame = selectionOverlayFrame(BOX, angle);
      expect(frame.center).toEqual({ x: 140, y: 130 });
      expect(frame.width).toBe(BOX.width);
      expect(frame.height).toBe(BOX.height);
    }
  });
});

describe("resize handle cursors", () => {
  it("matches the shared solver for every handle at every angle", () => {
    for (const rotation of [0, 15, 45, 90, 135, 270]) {
      const { host, dispose } = mountOverlay(rotation);
      const frame = selectionOverlayFrame(BOX, rotation);
      for (const direction of RESIZE_HANDLE_DIRECTIONS) {
        const handle = host.querySelector(
          `[data-direction="${direction}"]`,
        ) as HTMLElement | null;
        expect(handle, `${direction} at ${rotation}`).not.toBeNull();
        expect(handle!.style.cursor).toBe(cursorForHandle(frame, direction));
      }
      dispose();
    }
  });

  it("uses static compass cursors only when the frame is unrotated", () => {
    const { host, dispose } = mountOverlay(0);
    const expected: Record<ResizeHandleDirection, string> = {
      nw: "nwse-resize",
      n: "ns-resize",
      ne: "nesw-resize",
      e: "ew-resize",
      se: "nwse-resize",
      s: "ns-resize",
      sw: "nesw-resize",
      w: "ew-resize",
    };
    for (const [direction, cursor] of Object.entries(expected)) {
      const handle = host.querySelector(
        `[data-direction="${direction}"]`,
      ) as HTMLElement;
      expect(handle.style.cursor).toBe(cursor);
    }
    dispose();
  });

  it("applies the same rotated cursors in crop mode", () => {
    const { host, dispose } = mountOverlay(
      90,
      "oasis-editor-image-crop-overlay",
    );
    const frame = selectionOverlayFrame(BOX, 90);
    const east = host.querySelector('[data-direction="e"]') as HTMLElement;
    expect(east.style.cursor).toBe(cursorForHandle(frame, "e"));
    expect(east.style.cursor).toBe("ns-resize");
    dispose();
  });

  it("keeps the rotation knob and hides handles in read-only mode", () => {
    const { host, dispose } = mountOverlay(45);
    expect(host.querySelector(".oasis-editor-rotate-handle")).not.toBeNull();
    dispose();

    const host2 = document.createElement("div");
    const dispose2 = render(
      () =>
        ResizeHandlesOverlay({
          box: () => BOX,
          readOnly: true,
          variantClass: "image",
          rotation: () => 45,
          onResizeStart: (): void => undefined,
        }),
      host2,
    );
    expect(host2.querySelector("[data-direction]")).toBeNull();
    dispose2();
  });

  it("paints an authored chart selection frame without handles", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        ResizeHandlesOverlay({
          box: () => BOX,
          readOnly: true,
          variantClass:
            "oasis-editor-chart-selection-overlay oasis-editor-authored-chart-selection-overlay",
          onResizeStart: (): void => undefined,
        }),
      host,
    );
    const overlay = host.querySelector(
      ".oasis-editor-authored-chart-selection-overlay",
    ) as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay!.style.display).not.toBe("none");
    expect(overlay!.style.pointerEvents).toBe("none");
    expect(overlay!.querySelector("[data-direction]")).toBeNull();
    expect(overlay!.querySelector(".oasis-editor-rotate-handle")).toBeNull();
    dispose();
  });

  it("renders no interactive handles when nothing is selected", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        ResizeHandlesOverlay({
          box: () => null,
          readOnly: false,
          variantClass: "image",
          rotation: () => 30,
          onResizeStart: (): void => undefined,
        }),
      host,
    );
    const overlay = host.querySelector(
      ".oasis-editor-selection-overlay",
    ) as HTMLElement;
    expect(overlay.style.display).toBe("none");
    expect(overlay.style.pointerEvents).toBe("none");
    dispose();
  });
});

describe("repeated text-box instances", () => {
  function buildState(): EditorState {
    const paragraph = createEditorParagraphFromRuns([
      {
        text: "￼",
        textBox: {
          width: 160,
          height: 90,
          blocks: [createEditorParagraphFromRuns([{ text: "box" }])],
          floating: { type: "floating", wrap: "square" },
        },
      },
    ]);
    const base = createEditorStateFromDocument(
      createEditorDocument([paragraph]),
    );
    return {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 0),
        focus: paragraphOffsetToPosition(paragraph, 1),
      },
    };
  }

  it("selects the hinted page occurrence instead of the first repeat", () => {
    const state = buildState();
    const paragraphId = getParagraphs(state)[0]!.id;
    const instance = {
      paragraphId,
      paragraphIndex: 0,
      zone: "main" as const,
      startOffset: 0,
      endOffset: 1,
      left: 130,
      width: 160,
      height: 90,
      rotation: 0,
    };
    const snapshot = {
      surfaceRect: { left: 0, top: 0, width: 900, height: 700 } as DOMRect,
      pages: [],
      paragraphs: [],
      paragraphsById: new Map(),
      inlineImages: [],
      floatingImages: [],
      inlineTextBoxes: [],
      floatingTextBoxes: [
        { ...instance, pageIndex: 0, top: 240 },
        { ...instance, pageIndex: 1, top: 900 },
      ],
      unsupportedRegions: [],
    } as unknown as CanvasLayoutSnapshot;

    const geometry = computeCanvasSelectionGeometry(snapshot, state, {
      paragraphId,
      offset: 0,
      top: 900,
      pageIndex: 1,
    });
    expect(geometry.selectedTextBoxBox?.top).toBe(900);
    expect(geometry.selectedTextBoxBox?.floating).toBe(true);

    const firstPage = computeCanvasSelectionGeometry(snapshot, state, {
      paragraphId,
      offset: 0,
      top: 240,
      pageIndex: 0,
    });
    expect(firstPage.selectedTextBoxBox?.top).toBe(240);

    // Without a hint the legacy first-match behaviour is preserved.
    expect(
      computeCanvasSelectionGeometry(snapshot, state).selectedTextBoxBox?.top,
    ).toBe(240);
  });
});

describe("floating anchor marker overlay", () => {
  it("paints the marker at the anchor line and exposes the lock state", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        FloatingAnchorMarkerOverlay({
          box: {
            paragraphId: "paragraph:1",
            pageIndex: 2,
            zone: "header",
            left: 300,
            top: 400,
            height: 24,
            textBox: false,
            locked: true,
          },
          label: "Anchor locked",
        }),
      host,
    );
    const marker = host.querySelector<HTMLElement>(
      ".oasis-editor-floating-anchor",
    );
    expect(marker).not.toBeNull();
    expect(marker!.dataset.locked).toBe("true");
    expect(marker!.dataset.pageIndex).toBe("2");
    expect(marker!.dataset.zone).toBe("header");
    // Engine 3.0: 22px badge, 6px gap before the first line (left − 28),
    // vertically centered on the line (top + height/2 − 11).
    expect(marker!.style.left).toBe("272px");
    expect(marker!.style.top).toBe("401px");
    expect(marker!.title).toBe("Anchor locked");
    // Recognizable glyphs, not a bare dot: anchor + lock badge for locked.
    expect(
      marker!.querySelector(".oasis-editor-floating-anchor-glyph"),
    ).not.toBeNull();
    expect(
      marker!.querySelector(".oasis-editor-floating-anchor-lock"),
    ).not.toBeNull();
    expect(marker!.dataset.dropTarget).toBe("none");
    dispose();
  });

  it("renders a focusable button only when the anchor can be dragged", () => {
    const host = document.createElement("div");
    const dispose = render(
      () =>
        FloatingAnchorMarkerOverlay({
          box: {
            paragraphId: "paragraph:1",
            pageIndex: 0,
            zone: "main",
            left: 300,
            top: 400,
            height: 24,
            textBox: false,
            locked: false,
          },
          label: "Object anchor",
          onPointerDown: (): void => undefined,
        }),
      host,
    );
    const marker = host.querySelector<HTMLElement>(
      ".oasis-editor-floating-anchor",
    );
    expect(marker).not.toBeNull();
    expect(marker!.tagName).toBe("BUTTON");
    expect(marker!.getAttribute("aria-label")).toBe("Object anchor");
    expect(marker!.getAttribute("aria-hidden")).toBeNull();
    expect(marker!.dataset.draggable).toBe("true");
    dispose();
  });
});
