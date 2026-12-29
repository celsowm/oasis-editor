import {
  type EditorState,
  type EditorPosition,
  type EditorParagraphNode,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { setSelection } from "@/core/commands/selection.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import { resolveTocLinkNavigation } from "@/core/document/tocLinkNavigation.js";
import { resolveBookmarkLinkNavigation } from "@/core/document/bookmarkNavigation.js";
import { isAllowedHtmlHref } from "@/core/html/safeHtmlHref.js";
import { createSurfaceGesture, isTouch, slopFor } from "./surfaceGesture.js";
import {
  resolveSurfaceSelection,
  resolveTripleClickParagraphRange,
  selectSurfaceWord,
} from "./surfaceSelection.js";
import { selectSurfaceObject } from "./surfaceObjectSelection.js";
import type { UseEditorSurfaceEventsProps } from "./surfaceEventTypes.js";
export type { UseEditorSurfaceEventsProps } from "./surfaceEventTypes.js";

/**
 * A triple-click reuses the cached mouse-down hit test only when the click is
 * "tight": it must land within this many milliseconds of the mouse-down and
 * within this many pixels of where the mouse went down. Otherwise the hit is
 * recomputed from the click position.
 */
const REUSE_MOUSE_DOWN_HIT_MAX_AGE_MS = 600;
const REUSE_MOUSE_DOWN_HIT_MAX_DISTANCE_PX = 8;

export function createEditorSurfaceEvents(
  deps: UseEditorSurfaceEventsProps,
): ReturnType<typeof createEditorSurfaceEventsImpl> {
  return createEditorSurfaceEventsImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorSurfaceEventsImpl(deps: UseEditorSurfaceEventsProps) {
  let clickStreak = 0;
  let lastClickAt = 0;
  let lastClickX = 0;
  let lastClickY = 0;
  let lastMouseDownHit: SurfaceHit | null = null;
  let lastMouseDownAt = 0;
  let lastMouseDownX = 0;
  let lastMouseDownY = 0;

  const gesture = createSurfaceGesture(
    deps,
    commitTouchTap,
    beginTouchLongPress,
  );
  const stopDragging = gesture.stop;
  const drawingHyperlinkFromHit = (
    hit: SurfaceHit | null,
  ): string | undefined => {
    const hyperlink = hit?.image?.hyperlink ?? hit?.textBox?.hyperlink;
    return hyperlink?.trim() || undefined;
  };
  const openExternalHyperlink = (href: string): void => {
    if (deps.openHyperlink) {
      deps.openHyperlink(href);
      return;
    }
    if (typeof window !== "undefined" && typeof window.open === "function") {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  };
  const followDrawingHyperlink = (
    state: EditorState,
    href: string,
  ): boolean => {
    if (href.startsWith("#")) {
      if (href.length < 2) return false;
      const next = resolveBookmarkLinkNavigation(state, href);
      if (!next) return false;
      deps.applyState(next);
      deps.scrollToLinkedParagraph?.(next.selection.focus.paragraphId);
      return true;
    }
    if (!isAllowedHtmlHref(href)) return false;
    openExternalHyperlink(href);
    return true;
  };
  const handleZoneTransitionDown = (
    state: EditorState,
    hit: SurfaceHit,
    clickDetail: number,
  ): void => {
    if (clickDetail < 2) {
      stopDragging();
      deps.focusInputAfterPointerSelection();
      return;
    }
    if (hit.resolvedFromParagraph) {
      deps.applyState(
        resolveSurfaceSelection(
          state,
          hit.zone,
          {
            ...state,
            selection: {
              anchor: { ...hit.position },
              focus: { ...hit.position },
            },
          },
          hit.position,
        ),
      );
    } else {
      deps.applyState(resolveSurfaceSelection(state, hit.zone, state));
    }
    stopDragging();
    deps.focusInputAfterPointerSelection();
  };

  const handleShiftClickDown = (
    state: EditorState,
    hit: SurfaceHit,
    pointerId: number,
  ): void => {
    deps.applyState(
      resolveSurfaceSelection(
        state,
        hit.zone,
        setSelection(state, {
          anchor: state.selection.anchor,
          focus: hit.position,
        }),
        hit.position,
      ),
    );
    gesture.startDrag(pointerId, state.selection.anchor);
    deps.focusInputAfterPointerSelection();
  };

  const handleTripleClickDown = (
    state: EditorState,
    hit: SurfaceHit,
    paragraph: EditorParagraphNode,
  ): void => {
    const range = resolveTripleClickParagraphRange(state, paragraph, hit.zone);
    deps.applyState(
      resolveSurfaceSelection(
        state,
        hit.zone,
        setSelection(state, { anchor: range.start, focus: range.end }),
        range.start,
      ),
    );
    stopDragging();
    deps.focusInputAfterPointerSelection();
  };

  const handleDoubleClickDown = (
    state: EditorState,
    hit: SurfaceHit,
    paragraph: EditorParagraphNode,
  ): void => {
    let offset = 0;
    const mathRun = paragraph.runs.find((run): boolean => {
      const hitRun =
        run.kind === "math" &&
        hit.paragraphOffset >= offset &&
        hit.paragraphOffset <= offset + run.text.length;
      offset += run.text.length;
      return hitRun;
    });
    if (mathRun?.kind === "math") {
      const position = paragraphOffsetToPosition(
        paragraph,
        hit.paragraphOffset,
      );
      deps.applyState(
        resolveSurfaceSelection(
          state,
          hit.zone,
          setSelection(state, { anchor: position, focus: position }),
          position,
        ),
      );
      stopDragging();
      deps.openEquationDialog(mathRun.math, mathRun.id);
      return;
    }
    deps.applyState(selectSurfaceWord(state, hit, paragraph));
    stopDragging();
    deps.focusInputAfterPointerSelection();
  };
  /**
   * Applies a resolved surface hit. Mouse and pen reach this straight from
   * `pointerdown`; touch reaches it from `pointerup`, once the gesture has been
   * confirmed to be a tap rather than a scroll.
   */
  const dispatchSurfaceDown = (
    state: EditorState,
    hit: SurfaceHit | null,
    clickDetail: number,
    event: PointerEvent,
  ): void => {
    deps.imageOps.stopImageDrag();
    deps.imageOps.stopImageResize();
    deps.clearPreferredColumn();
    deps.resetTransactionGrouping();

    if (!hit) {
      deps.focusInputAfterPointerSelection();
      return;
    }
    // Ctrl/Cmd-click on a linked drawing follows its direct hyperlink. Plain
    // clicks keep the existing select/drag behaviour.
    if (
      !isTouch(event) &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey
    ) {
      const drawingLink = drawingHyperlinkFromHit(hit);
      if (drawingLink && followDrawingHyperlink(state, drawingLink)) {
        stopDragging();
        clickStreak = 0;
        deps.focusInputAfterPointerSelection();
        return;
      }
    }
    // Modifier-click follows only a qualified internal TOC target. No
    // document mutation or history transaction, and no external URL opening.
    if (
      !isTouch(event) &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      hit.zone === "main" &&
      hit.resolvedFromParagraph &&
      hit.insideTextLine &&
      !hit.image &&
      !hit.textBox &&
      !hit.chart &&
      !hit.smartArt
    ) {
      const next = resolveTocLinkNavigation(
        state,
        hit.paragraphId,
        hit.paragraphOffset,
      );
      if (next) {
        stopDragging();
        clickStreak = 0;
        deps.applyState(next);
        deps.focusInputAfterPointerSelection();
        deps.scrollToLinkedParagraph?.(next.selection.focus.paragraphId);
        return;
      }
    }
    // Dragging selected text to move it is a mouse/pen gesture: with a finger
    // the same motion is a scroll, and there is no modifier to tell them apart.
    if (
      !hit.chart &&
      !hit.smartArt &&
      !isTouch(event) &&
      deps.textDrag?.tryStartTextDrag(event, hit)
    ) {
      stopDragging();
      deps.focusInputAfterPointerSelection();
      return;
    }

    const paragraph = deps.getParagraphById(state.document, hit.paragraphId);
    const isZoneTransition = hit.zone !== (state.activeZone ?? "main");

    if (isZoneTransition) {
      handleZoneTransitionDown(state, hit, clickDetail);
      return;
    }

    if (
      selectSurfaceObject(
        deps,
        state,
        hit,
        paragraph,
        event,
        clickDetail,
        stopDragging,
      )
    )
      return;
    if (event.shiftKey && hit.resolvedFromParagraph) {
      handleShiftClickDown(state, hit, event.pointerId);
      return;
    }
    if (clickDetail >= 3 && paragraph) {
      handleTripleClickDown(state, hit, paragraph);
      return;
    }
    if (clickDetail === 2 && paragraph) {
      handleDoubleClickDown(state, hit, paragraph);
      return;
    }

    if (!hit.resolvedFromParagraph) {
      deps.focusInputAfterPointerSelection();
      return;
    }

    // Anchor the drag at the precise clicked offset, not the table cell start.
    // Cross-cell selection is detected from cell locations (not offsets), so
    // snapping to the cell anchor here would only break in-cell text selection
    // (e.g. dragging right-to-left within a single cell).
    deps.applyState(
      resolveSurfaceSelection(
        state,
        hit.zone,
        {
          ...state,
          selection: {
            anchor: { ...hit.position },
            focus: { ...hit.position },
          },
        },
        hit.position,
      ),
    );
    // Only mouse and pen extend the selection by dragging from the caret. A
    // finger that keeps moving is scrolling; touch extends via long-press.
    if (!isTouch(event)) {
      gesture.startDrag(event.pointerId, hit.position);
    }
    deps.focusInputAfterPointerSelection();
  };

  /** A touch that lifted in place: place the caret and raise the keyboard. */

  function commitTouchTap(
    hit: SurfaceHit | null,
    clickDetail: number,
    event: PointerEvent,
  ): void {
    dispatchSurfaceDown(deps.state(), hit, clickDetail, event);
    // iOS Safari opens the on-screen keyboard only when `focus()` runs inside
    // the user gesture. The rAF-deferred focus used for mouse is ignored there,
    // so the caret would land with no keyboard.
    deps.focusInputSync();
  }

  function beginTouchLongPress(
    hit: SurfaceHit | null,
    x: number,
    y: number,
  ): EditorPosition | null {
    if (!hit?.resolvedFromParagraph) return null;
    const state = deps.state();
    const paragraph = deps.getParagraphById(state.document, hit.paragraphId);
    if (!paragraph) return null;
    const next = selectSurfaceWord(state, hit, paragraph);
    deps.applyState(next);
    deps.focusInputSync();
    deps.onEditorContextMenuAtPoint?.(x, y);
    return next.selection.anchor;
  }
  const handleSurfacePointerDown = (event: PointerEvent): void => {
    // Non-primary buttons (e.g. right-click for the context menu) must not
    // alter the selection or steal focus mid-drag.
    if (event.button !== 0) {
      return;
    }
    // Engine 3.1 §4: while a gesture owns the editor (resize/rotate/crop/
    // drag/anchor/table/text-drag), a surface press is a competing pointer
    // by definition — ignore it without touching selection or focus. The
    // owning gesture keeps receiving its window-level events.
    if (deps.interactionCoordinator?.isActive()) {
      return;
    }
    const now = Date.now();
    const distance = Math.hypot(
      event.clientX - lastClickX,
      event.clientY - lastClickY,
    );
    const withinStreakWindow =
      now - lastClickAt <= 450 && distance <= slopFor(event, 6);
    clickStreak = withinStreakWindow ? clickStreak + 1 : 1;
    lastClickAt = now;
    lastClickX = event.clientX;
    lastClickY = event.clientY;
    // Touch reports `detail` as 0 or 1 regardless of tap count, so the streak
    // we track ourselves is what makes double/triple tap work there.
    const clickDetail = Math.max(event.detail, clickStreak);

    const state = deps.state();
    deps.clearPendingCaretTextStyle();
    // Dragging a table edge is unambiguous on every pointer type, so it claims
    // the gesture here and suppresses the browser's own panning.
    if (deps.tableResize.handlePointerDown(event)) {
      event.preventDefault();
      return;
    }

    const hit = deps.resolveSurfaceHitAtPoint(event.clientX, event.clientY, {
      pierce: event.altKey,
    });
    lastMouseDownHit = hit;
    lastMouseDownAt = now;
    lastMouseDownX = event.clientX;
    lastMouseDownY = event.clientY;

    if (isTouch(event)) {
      // Deliberately no `preventDefault`: the page must stay scrollable under
      // the finger. Nothing is applied to the document yet — `pointerup`
      // decides tap versus scroll, and the timer below decides long-press.

      gesture.startTouch(event, hit, clickDetail, now);
      return;
    }

    event.preventDefault();
    dispatchSurfaceDown(state, hit, clickDetail, event);
  };

  const handleSurfaceDblClick = (event: MouseEvent): void => {
    event.preventDefault();
    // Keep default browser text selection disabled, but do not block bubbling:
    // some environments sequence triple-click as dblclick + click.
  };

  const handleSurfacePointerMove = (event: PointerEvent): void => {
    const target = event.currentTarget as { style?: { cursor: string } } | null;
    if (!target?.style || isTouch(event)) return;
    if (deps.interactionCoordinator?.isActive()) {
      target.style.cursor = "";
      return;
    }
    const hit = deps.resolveSurfaceHitAtPoint(event.clientX, event.clientY, {
      pierce: event.altKey,
    });
    target.style.cursor = drawingHyperlinkFromHit(hit) ? "pointer" : "";
  };

  const handleSurfaceClick = (event: MouseEvent): void => {
    if (event.ctrlKey || event.metaKey || event.detail < 3) {
      return;
    }
    event.preventDefault();
    const state = deps.state();
    const distanceFromMouseDown = Math.hypot(
      event.clientX - lastMouseDownX,
      event.clientY - lastMouseDownY,
    );
    const useMouseDownHit =
      Date.now() - lastMouseDownAt <= REUSE_MOUSE_DOWN_HIT_MAX_AGE_MS &&
      distanceFromMouseDown <= REUSE_MOUSE_DOWN_HIT_MAX_DISTANCE_PX;
    const hit = useMouseDownHit
      ? lastMouseDownHit
      : deps.resolveSurfaceHitAtPoint(event.clientX, event.clientY);
    if (!hit?.resolvedFromParagraph) {
      deps.focusInputAfterPointerSelection();
      return;
    }

    const paragraph = deps.getParagraphById(state.document, hit.paragraphId);
    if (!paragraph) {
      deps.focusInputAfterPointerSelection();
      return;
    }

    handleTripleClickDown(state, hit, paragraph);
  };
  const handleParagraphPointerDown = (
    _paragraphId: string,
    event: PointerEvent & { currentTarget: HTMLParagraphElement },
  ): void => {
    if (event.button !== 0) {
      return;
    }
    // Touch must keep its default action so the page can still scroll; the
    // pointerdown handler decides what the gesture means.
    if (!isTouch(event)) {
      event.preventDefault();
    }
    handleSurfacePointerDown(event);
  };

  return {
    handleSurfacePointerDown,
    handleSurfacePointerMove,
    handleSurfaceClick,
    handleSurfaceDblClick,
    handleParagraphPointerDown,
    resetClickStreak(): void {
      clickStreak = 0;
    },
    stopDragging,
  };
}
