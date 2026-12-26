import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import type {
  EditorLayoutParagraph,
  EditorState,
  EditorLayoutDocument,
} from "@/core/model.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import { projectTrackedRevisions } from "@/core/document/trackedRevisions.js";
import { reviewDisplayProjection } from "@/core/commands/reviewMarkup.js";
import { computeCommentHighlights } from "@/ui/canvas/CanvasCommentGeometry.js";
import { computeRevisionMarkup } from "@/ui/canvas/CanvasRevisionGeometry.js";
import { computeRevisionBalloons } from "@/ui/canvas/CanvasRevisionBalloonGeometry.js";
import { computeChangeBars } from "@/ui/canvas/CanvasChangeBarGeometry.js";
import {
  bumpLayoutMetricsEpoch,
  layoutMetricsEpoch,
  projectDocumentLayout,
} from "@/layoutProjection/index.js";
import { createCanvasLayoutSnapshotProvider } from "@/ui/canvas/canvasLayoutSnapshotProvider.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
  type FloatingDragPreview,
} from "@/ui/canvas/dragPreview.js";
import { canvasTextMeasurer } from "@/ui/canvas/canvasTextMeasurer.js";
import { createLayoutIdentityStabilizer } from "@/ui/layoutIdentity.js";
import { type CaretMotionPreferences } from "@/ui/caret/caretOptions.js";
import { CaretPresentation } from "@/ui/caret/CaretPresentation.js";
import {
  createCaretPresentationAdapter,
  createDefaultScheduler,
  type CaretAdapter,
} from "@/ui/caret/CaretPresentationAdapter.js";
import type { CaretCause } from "@/ui/caret/caretTiming.js";
import {
  CARET_OFFSCREEN_SLACK_PX,
  caretBarWithinRect,
} from "@/ui/caret/caretTiming.js";
import {
  computeCaretScrollDelta,
  isWholeStorySelection,
  shouldRevealCaret,
} from "@/ui/caret/caretScrollFollow.js";
import { roundTo } from "@/utils/round.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
import type {
  CaretBox,
  ChangeBarBox,
  CommentHighlightBox,
  FloatingAnchorBox,
  InputBox,
  RevisionMarkupBox,
  SelectionBox,
} from "@/ui/editorUiTypes.js";
import type {
  SelectedImageSelectionBox,
  SelectedTextBoxSelectionBox,
  SelectedTableBox,
} from "@/ui/canvas/CanvasSelectionGeometry.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/CanvasLayoutSnapshot.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";

/** Proofing session port (PF-05): receives every layout snapshot sync. */
export interface EditorLayoutProofingPort {
  syncSnapshot: (snapshot: CanvasLayoutSnapshot | null) => void;
}

interface UseEditorLayoutProps {
  state: EditorState;
  surfaceRef: () => HTMLDivElement | undefined;
  viewportRef: () => HTMLDivElement | undefined;
  isImporting?: () => boolean;
  /** Current visual zoom factor; the snapshot stays zoom-invariant. */
  zoomFactor?: () => number;
  /**
   * Host caret preferences (CARET-09). Read reactively; undefined keeps the
   * documented defaults and follows the OS reduced-motion signal.
   */
  caretPreferences?: () => CaretMotionPreferences | undefined;
  /** Optional proofing session; receives null on every cleared snapshot. */
  proofing?: EditorLayoutProofingPort;
  /**
   * Editor-scoped transient preview store (Engine 3.0). Defaults to the
   * shared module store for non-editor callers.
   */
  dragPreviewStore?: DragPreviewStore;
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4/§6). While any
   * gesture owns the editor — including the armed phase before the first
   * preview write, and crop which never uses the preview store — a
   * momentarily unavailable snapshot keeps the last selection boxes.
   */
  interactionCoordinator?: InteractionCoordinator;
}

type LayoutSyncReason =
  "selection" | "scroll" | "content-change" | "resize" | "import" | "view";

export interface LayoutInvalidation {
  dirtyParagraphIds?: string[];
  structureChanged?: boolean;
  dirtyAll?: boolean;
}

function scheduleFrame(callback: () => void): number {
  if (
    typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function"
  ) {
    return window.requestAnimationFrame((): void => callback());
  }
  return globalThis.setTimeout(callback, 16) as unknown as number;
}

function normalizeParagraphLayouts(
  current: Record<string, EditorLayoutParagraph>,
  dirtyParagraphIds: string[],
): Record<string, EditorLayoutParagraph> {
  if (dirtyParagraphIds.length === 0) {
    return current;
  }
  // Only allocate a new object (which triggers a re-projection) when a dirty id
  // is actually present. Otherwise return the same reference so dependent memos
  // don't recompute for a no-op invalidation.
  let next: Record<string, EditorLayoutParagraph> | undefined;
  for (const paragraphId of dirtyParagraphIds) {
    if (Object.prototype.hasOwnProperty.call(current, paragraphId)) {
      next ??= { ...current };
      delete next[paragraphId];
    }
  }
  return next ?? current;
}

export function useEditorLayout(
  props: UseEditorLayoutProps,
): ReturnType<typeof useEditorLayoutImpl> {
  return useEditorLayoutImpl(props);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function useEditorLayoutImpl(props: UseEditorLayoutProps) {
  const [measuredBlockHeights, setMeasuredBlockHeights] = createSignal<
    Record<string, number>
  >({});
  const [measuredParagraphLayouts, setMeasuredParagraphLayouts] = createSignal<
    Record<string, EditorLayoutParagraph>
  >({});
  const [inputBox, setInputBox] = createSignal<InputBox>({
    left: 0,
    top: 0,
    height: 28,
  });
  const [selectionBoxes, setSelectionBoxes] = createSignal<SelectionBox[]>([]);
  const [commentHighlights, setCommentHighlights] = createSignal<
    CommentHighlightBox[]
  >([]);
  const [revisionMarkupBoxes, setRevisionMarkupBoxes] = createSignal<
    RevisionMarkupBox[]
  >([]);
  const [changeBarBoxes, setChangeBarBoxes] = createSignal<ChangeBarBox[]>([]);
  const [selectedFloatingAnchor, setSelectedFloatingAnchor] =
    createSignal<FloatingAnchorBox | null>(null);
  const [selectedImageBox, setSelectedImageBox] =
    createSignal<SelectedImageSelectionBox | null>(null);
  const [selectedTextBoxBox, setSelectedTextBoxBox] =
    createSignal<SelectedTextBoxSelectionBox | null>(null);
  const [selectedTableBox, setSelectedTableBox] =
    createSignal<SelectedTableBox | null>(null);
  const [caretBox, setCaretBox] = createSignal<CaretBox>({
    left: 0,
    top: 0,
    height: 28,
    visible: false,
  });
  // CARET-05/06/09: the presentation controller is the sole caret painter.
  // Preferences come from the host plus the OS reduced-motion signal; omitted
  // values resolve to the documented defaults.
  const [caretOpacity, setCaretOpacity] = createSignal(1);
  const [paintedCaretBox, setPaintedCaretBox] = createSignal<CaretBox>({
    left: 0,
    top: 0,
    height: 28,
    visible: false,
  });
  let caretVisualHint: CaretVisualHint | undefined;
  const reportCaretVisualHint = (hint: CaretVisualHint): void => {
    caretVisualHint = hint;
  };
  let caretSurfaceOrigin = { left: 0, top: 0 };
  const reducedMotionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const [systemReducedMotion, setSystemReducedMotion] = createSignal(
    reducedMotionQuery?.matches ?? false,
  );
  let caretAdapter: CaretAdapter | undefined;
  let caretAdapterSignature = "";
  const buildCaretAdapter = (): void => {
    const preferences = props.caretPreferences?.();
    const signature = `${JSON.stringify(preferences ?? null)}|${systemReducedMotion()}`;
    if (signature === caretAdapterSignature) return;
    caretAdapterSignature = signature;
    const presentation = new CaretPresentation(
      preferences ?? {},
      systemReducedMotion(),
    );
    const adapter = createCaretPresentationAdapter(
      presentation,
      createDefaultScheduler(),
    );
    adapter.setListener((look): void => {
      setCaretOpacity(look.opacity);
      setPaintedCaretBox({
        left: look.bar.start.x - caretSurfaceOrigin.left,
        top: look.bar.start.y - caretSurfaceOrigin.top,
        height: Math.max(1, look.bar.end.y - look.bar.start.y),
        visible: caretBox().visible,
      });
    });
    const previous = caretAdapter;
    caretAdapter = adapter;
    previous?.dispose();
  };
  buildCaretAdapter();
  onCleanup((): void => caretAdapter?.dispose());

  const hidePaintedCaret = (): void => {
    caretAdapter?.hide();
    setCaretOpacity(0);
    setPaintedCaretBox((current): CaretBox => ({
      ...current,
      visible: false,
    }));
  };

  // View identity for the glide state machine: zoom, viewport size, document
  // replacement and page geometry must never interpolate between unrelated
  // frames. Content reflow is deliberately excluded — typing may legitimately
  // move the caret while the layout object is rebuilt (CARET-05/2.1).
  const layoutViewSignature = (layout: EditorLayoutDocument): string => {
    const page = layout.pages[0];
    if (!page) return "empty";
    const settings = page.pageSettings;
    const margins = settings.margins;
    const columns = settings.columns;
    return [
      roundTo(settings.width, 2),
      roundTo(settings.height, 2),
      settings.orientation ?? "portrait",
      roundTo(margins.top, 2),
      roundTo(margins.right, 2),
      roundTo(margins.bottom, 2),
      roundTo(margins.left, 2),
      roundTo(margins.gutter, 2),
      columns
        ? `${columns.count}x${roundTo(columns.space, 2)}${columns.separator ? "s" : ""}`
        : "1",
    ].join(",");
  };

  let reportedCaretCause: CaretCause | undefined;
  let reportedCaretCauseExpiry: ReturnType<typeof setTimeout> | undefined;
  const clearReportedCaretCause = (): void => {
    reportedCaretCause = undefined;
    if (reportedCaretCauseExpiry !== undefined) {
      clearTimeout(reportedCaretCauseExpiry);
      reportedCaretCauseExpiry = undefined;
    }
  };
  const reportCaretCause = (cause: CaretCause): void => {
    reportedCaretCause = cause;
    if (reportedCaretCauseExpiry !== undefined) {
      clearTimeout(reportedCaretCauseExpiry);
    }
    // If the key produces no layout sync (e.g. a consumed Escape), the cause
    // expires before a later pointer sync could mistake it for a reveal.
    reportedCaretCauseExpiry = setTimeout((): void => {
      reportedCaretCauseExpiry = undefined;
      reportedCaretCause = undefined;
    }, 0);
  };
  const takeReportedCaretCause = (): CaretCause | undefined => {
    const cause = reportedCaretCause;
    clearReportedCaretCause();
    return cause;
  };

  const causeForSyncReason = (reason: LayoutSyncReason): CaretCause => {
    switch (reason) {
      case "scroll":
        return "scroll";
      case "content-change":
        return "typing";
      case "resize":
      case "import":
      case "view":
        return "view";
      default:
        return "programmatic";
    }
  };
  const [preferredColumnX, setPreferredColumnX] = createSignal<number | null>(
    null,
  );
  const stabilize = createLayoutIdentityStabilizer();
  // Display for Review: final/original/simple modes render a *resolved*
  // document. The raw revision marks stay untouched in the model; only the
  // layout sees the projection. Simple Markup resolves to the accepted (final)
  // text and paints margin change bars instead of inline markup.
  const renderDocument = createMemo(
    (): import("@/core/model.js").EditorDocument => {
      layoutMetricsEpoch();
      const view = reviewDisplayProjection(props.state.reviewDisplayMode);
      if (view === null) {
        return props.state.document;
      }
      return projectTrackedRevisions(props.state.document, view).document;
    },
  );
  const documentLayout = createMemo((): EditorLayoutDocument => {
    layoutMetricsEpoch();
    return stabilize(
      projectDocumentLayout(
        renderDocument(),
        undefined,
        measuredBlockHeights(),
        measuredParagraphLayouts(),
        {
          measurer: canvasTextMeasurer,
        },
      ),
    );
  });
  const canvasSnapshotProvider = createCanvasLayoutSnapshotProvider();

  // OT-03 transient drag preview: patch the cached snapshot's entries for
  // the dragged run from their recorded originals (delta for moves, absolute
  // frame for resizes, rotation for rotates), so selection geometry, the
  // overlay and snap reads follow the gesture while canonical state is
  // untouched. Painters apply the same preview via the store. Originals are
  // recorded per entry object in a WeakMap, so a rebuilt snapshot (new entry
  // objects) simply re-records on its first patch.
  interface PreviewEntryOriginal {
    left: number;
    top: number;
    width: number;
    height: number;
    rotation?: number;
  }
  const previewOriginals = new WeakMap<object, PreviewEntryOriginal>();
  const patchSnapshotForPreview = (
    preview: FloatingDragPreview | null,
  ): void => {
    const surface = props.surfaceRef();
    if (!surface) return;
    const snapshot = canvasSnapshotProvider.getCanvasLayoutSnapshot({
      surface,
      state: props.state,
      documentLayout: documentLayout(),
      zoomFactor: props.zoomFactor?.(),
    });
    if (!snapshot) return;
    const key = preview ? `${preview.paragraphId}:${preview.startOffset}` : "";
    const visit = (entry: {
      paragraphId: string;
      startOffset: number;
      left: number;
      top: number;
      width: number;
      height: number;
      rotation?: number;
    }): void => {
      // First visit of an entry object is always pre-patch (patching only
      // happens here), so recording here captures true originals.
      let original = previewOriginals.get(entry);
      if (!original) {
        original = {
          left: entry.left,
          top: entry.top,
          width: entry.width,
          height: entry.height,
          rotation: entry.rotation,
        };
        previewOriginals.set(entry, original);
      }
      const entryKey = `${entry.paragraphId}:${entry.startOffset}`;
      if (!preview || entryKey !== key) {
        entry.left = original.left;
        entry.top = original.top;
        entry.width = original.width;
        entry.height = original.height;
        entry.rotation = original.rotation;
        return;
      }
      if (preview.frame) {
        // Engine 3.0 coordinate-space fix: preview frames are recorded in
        // surface-content coordinates (the overlay-box space the resize
        // session solves in), while snapshot entries live in
        // surfaceRect-anchored client coordinates. Storing the frame
        // unconverted made the selection box negative during every resize
        // preview — the overlay was clipped outside the viewport for the
        // whole gesture ("controls disappear while resizing").
        entry.left = preview.frame.left + snapshot.surfaceRect.left;
        entry.top = preview.frame.top + snapshot.surfaceRect.top;
        entry.width = preview.frame.width;
        entry.height = preview.frame.height;
      } else {
        entry.left = original.left + preview.dx;
        entry.top = original.top + preview.dy;
        entry.width = original.width;
        entry.height = original.height;
      }
      entry.rotation = preview.rotation ?? original.rotation;
    };
    // Engine 3.0: inline entries preview too. Their painters already apply
    // the preview frame, but the snapshot patch (and therefore the
    // selection overlay) only visited floating entries, so an inline
    // resize left the outline parked at the pre-gesture size while the
    // painted object moved. One patch path for every object entry.
    for (const entry of snapshot.floatingImages) visit(entry);
    for (const entry of snapshot.floatingTextBoxes) visit(entry);
    for (const entry of snapshot.inlineImages) visit(entry);
    for (const entry of snapshot.inlineTextBoxes) visit(entry);
    // Inline charts are deliberately not patched here: their painter and
    // `selectedChartBox` already read the preview store directly, so a
    // snapshot patch would double-apply the delta.
  };
  const dragPreviewStore: DragPreviewStore =
    props.dragPreviewStore ?? defaultDragPreviewStore();
  onCleanup(
    dragPreviewStore.subscribe((preview) => {
      patchSnapshotForPreview(preview);
      requestInputBoxSync("selection");
    }),
  );

  let syncRequestId = 0;

  const syncInputBox = (
    reason: LayoutSyncReason = "selection",
    options: { suppressCaretReveal?: boolean } = {},
  ): void => {
    const reportedCause = takeReportedCaretCause();
    const suppressCaretReveal = options.suppressCaretReveal === true;
    const surface = props.surfaceRef();
    if (!surface) {
      props.proofing?.syncSnapshot(null);
      setSelectionBoxes([]);
      setCommentHighlights([]);
      setRevisionMarkupBoxes([]);
      setChangeBarBoxes([]);
      setSelectedImageBox(null);
      setSelectedFloatingAnchor(null);
      setSelectedTextBoxBox(null);
      setSelectedTableBox(null);
      setCaretBox(
        (
          current,
        ): { visible: false; left: number; top: number; height: number } => ({
          ...current,
          visible: false,
        }),
      );
      hidePaintedCaret();
      return;
    }

    const snapshot = canvasSnapshotProvider.getCanvasLayoutSnapshot({
      surface,
      state: props.state,
      documentLayout: documentLayout(),
      zoomFactor: props.zoomFactor?.(),
    });
    if (!snapshot) {
      // Engine 3.0 selection stability: while a preview gesture owns the
      // object, a momentarily unavailable snapshot (relayout in flight)
      // must not blank the selection overlay. Keep the last boxes; the
      // next successful sync (preview change or commit) recomputes them.
      // Engine 3.1 (§6): the coordinator widens this to the whole gesture —
      // the armed phase before the first move (preview store still empty)
      // and crop (which never writes the preview store) previously blanked
      // the overlay on a transient snapshot outage.
      if (dragPreviewStore.get() || props.interactionCoordinator?.isActive()) {
        return;
      }
      props.proofing?.syncSnapshot(null);
      setSelectionBoxes([]);
      setCommentHighlights([]);
      setRevisionMarkupBoxes([]);
      setChangeBarBoxes([]);
      setSelectedImageBox(null);
      setSelectedFloatingAnchor(null);
      setSelectedTextBoxBox(null);
      setSelectedTableBox(null);
      setCaretBox(
        (
          current,
        ): { visible: false; left: number; top: number; height: number } => ({
          ...current,
          visible: false,
        }),
      );
      hidePaintedCaret();
      return;
    }

    // A hint only describes one paragraph occurrence. Drop it when the logical
    // focus moved to another paragraph; same-paragraph syncs (typing, scroll,
    // resize) keep the page/column/cell instance.
    if (
      caretVisualHint &&
      caretVisualHint.paragraphId !== props.state.selection.focus.paragraphId
    ) {
      caretVisualHint = undefined;
    }

    // In resolved (final/original/simple) views the geometry of the raw
    // document no longer describes the painted document, so selection/caret
    // overlays and inline revision/comment decorations are hidden; the panel
    // remains usable. Simple Markup is the exception for decorations: it paints
    // margin change bars computed from the *projected* snapshot's line geometry
    // (the projected paragraphs keep the raw document's ids).
    const mode = props.state.reviewDisplayMode ?? "all";
    if (mode !== "all") {
      // Resolved review views hide selection/inline decorations, so proofing
      // marks are hidden too (their geometry would not match the projection).
      props.proofing?.syncSnapshot(null);
      setSelectionBoxes([]);
      setSelectedImageBox(null);
      setSelectedFloatingAnchor(null);
      setSelectedTextBoxBox(null);
      setSelectedTableBox(null);
      setCaretBox({ left: 0, top: 0, height: 28, visible: false });
      setInputBox({ left: 0, top: 0, height: 28 });
      setCommentHighlights([]);
      setRevisionMarkupBoxes([]);
      setChangeBarBoxes(
        mode === "simple" && props.state.showRevisionMarkup !== false
          ? computeChangeBars(snapshot, props.state)
          : [],
      );
      hidePaintedCaret();
      return;
    }

    const geometry = computeCanvasSelectionGeometry(
      snapshot,
      props.state,
      caretVisualHint,
    );
    props.proofing?.syncSnapshot(snapshot);
    setChangeBarBoxes([]);
    setSelectionBoxes(geometry.selectionBoxes);
    setRevisionMarkupBoxes(
      props.state.showRevisionMarkup === false
        ? []
        : [
            ...computeRevisionMarkup(snapshot, props.state),
            // Reviewer balloons share the decoration signal so they follow the
            // same All-Markup / showRevisionMarkup gating with no new plumbing.
            ...computeRevisionBalloons(snapshot, props.state),
          ],
    );
    setCommentHighlights(computeCommentHighlights(snapshot, props.state));
    setSelectedImageBox(geometry.selectedImageBox);
    setSelectedFloatingAnchor(geometry.floatingAnchor);
    setSelectedTextBoxBox(geometry.selectedTextBoxBox);
    setSelectedTableBox(geometry.selectedTableBox);
    setInputBox(geometry.inputBox);
    setCaretBox(geometry.caretBox);
    if (geometry.caretBox.visible) {
      const box = geometry.caretBox;
      let originX = snapshot.surfaceRect.left;
      let originY = snapshot.surfaceRect.top;
      let bar = {
        start: { x: box.left + originX, y: box.top + originY },
        end: { x: box.left + originX, y: box.top + originY + box.height },
      };
      // The visible viewport, in the same client-space coordinates as the bar.
      // Falling back to the surface rect keeps single-page/inline shells sane.
      const viewportElement = props.viewportRef();
      const viewportRect = viewportElement?.getBoundingClientRect();
      const visibleRect = viewportRect
        ? {
            left: viewportRect.left,
            top: viewportRect.top,
            right: viewportRect.right,
            bottom: viewportRect.bottom,
          }
        : {
            left: originX,
            top: originY,
            right: originX + snapshot.surfaceRect.width,
            bottom: originY + snapshot.surfaceRect.height,
          };
      const cause = reportedCause ?? causeForSyncReason(reason);
      const revealCaret =
        shouldRevealCaret(cause, {
          suppress:
            suppressCaretReveal ||
            props.interactionCoordinator?.isActive() === true ||
            dragPreviewStore.get() !== null,
        }) && !isWholeStorySelection(props.state);
      if (viewportElement && viewportRect && revealCaret) {
        const zoom = props.zoomFactor?.() ?? 1;
        const scale = zoom > 0 ? zoom : 1;
        const caretScreenLeft = snapshot.surfaceRect.left + box.left * scale;
        const caretScreenTop = snapshot.surfaceRect.top + box.top * scale;
        const caretRect = {
          left: caretScreenLeft,
          top: caretScreenTop,
          // The overlay paints a 2px border inside the zoomed layer.
          right: caretScreenLeft + Math.max(2, 2 * scale),
          bottom: caretScreenTop + Math.max(1, box.height * scale),
        };
        const scrollViewport = {
          left: viewportRect.left,
          top: viewportRect.top,
          right:
            viewportRect.left +
            (viewportElement.clientWidth || viewportRect.width),
          bottom:
            viewportRect.top +
            (viewportElement.clientHeight || viewportRect.height),
        };
        const delta = computeCaretScrollDelta(caretRect, scrollViewport);
        if (delta.left !== 0 || delta.top !== 0) {
          const beforeLeft = viewportElement.scrollLeft;
          const beforeTop = viewportElement.scrollTop;
          if (delta.left !== 0) {
            viewportElement.scrollLeft = beforeLeft + delta.left;
          }
          if (delta.top !== 0) {
            viewportElement.scrollTop = beforeTop + delta.top;
          }
          const appliedLeft = viewportElement.scrollLeft - beforeLeft;
          const appliedTop = viewportElement.scrollTop - beforeTop;
          if (appliedLeft !== 0 || appliedTop !== 0) {
            // Mirror the applied scroll in the local coordinate frame so the
            // next placement describes the caret where it now paints.
            originX -= appliedLeft;
            originY -= appliedTop;
            bar = {
              start: {
                x: bar.start.x - appliedLeft,
                y: bar.start.y - appliedTop,
              },
              end: {
                x: bar.end.x - appliedLeft,
                y: bar.end.y - appliedTop,
              },
            };
          }
        }
      }
      caretSurfaceOrigin = { left: originX, top: originY };
      caretAdapter?.place({
        bar,
        cause,
        visible: true,
        onscreen: caretBarWithinRect(
          bar,
          visibleRect,
          CARET_OFFSCREEN_SLACK_PX,
        ),
        viewKey: `z:${props.zoomFactor?.() ?? 1}|w:${roundTo(visibleRect.right - visibleRect.left, 2)}|h:${roundTo(visibleRect.bottom - visibleRect.top, 2)}|g:${layoutViewSignature(documentLayout())}`,
        documentId: props.state.document.id,
        viewport: visibleRect,
      });
    } else {
      hidePaintedCaret();
    }
  };

  let pendingSyncReason: LayoutSyncReason | undefined;
  let pendingSuppressCaretReveal = false;
  const mergeSyncReasons = (
    pending: LayoutSyncReason | undefined,
    next: LayoutSyncReason,
  ): LayoutSyncReason => {
    if (pending === undefined) return next;
    // A document edit and its selection/decoration effects arrive in one
    // microtask batch; editing must keep its typing reveal even when the
    // layout-decorating effects also request a view sync.
    if (pending === "content-change" || next === "content-change") {
      return "content-change";
    }
    return next;
  };
  const requestInputBoxSync = (
    reason: LayoutSyncReason = "selection",
  ): void => {
    pendingSyncReason = mergeSyncReasons(pendingSyncReason, reason);
    if (props.interactionCoordinator?.isActive() === true) {
      pendingSuppressCaretReveal = true;
    }
    const requestId = ++syncRequestId;
    queueMicrotask((): void => {
      if (requestId !== syncRequestId) {
        return;
      }
      const resolvedReason = pendingSyncReason ?? reason;
      const suppress = pendingSuppressCaretReveal;
      pendingSyncReason = undefined;
      pendingSuppressCaretReveal = false;
      syncInputBox(resolvedReason, { suppressCaretReveal: suppress });
    });
  };

  // CARET-09: follow OS reduced-motion changes without reloading the editor.
  if (reducedMotionQuery) {
    const handleReducedMotionChange = (): void => {
      setSystemReducedMotion(reducedMotionQuery.matches);
      buildCaretAdapter();
      requestInputBoxSync("resize");
    };
    reducedMotionQuery.addEventListener?.("change", handleReducedMotionChange);
    onCleanup((): void =>
      reducedMotionQuery.removeEventListener?.(
        "change",
        handleReducedMotionChange,
      ),
    );
  }

  // Host preference changes rebuild the (pure) presentation controller; the
  // logical caret target is re-resolved on the next sync.
  createEffect((): void => {
    props.caretPreferences?.();
    buildCaretAdapter();
    requestInputBoxSync("resize");
  });

  // CARET-06: blur and tab visibility stop presentation frames; focus and a
  // returning tab re-place from the authoritative logical selection.
  createEffect((): void => {
    const handleWindowBlur = (): void => hidePaintedCaret();
    const handleWindowFocus = (): void => requestInputBoxSync("resize");
    const handleVisibilityChange = (): void => {
      if (document.hidden) hidePaintedCaret();
      else requestInputBoxSync("resize");
    };
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    onCleanup((): void => {
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    });
  });

  const syncMeasuredLayoutMetrics = (
    reason: LayoutSyncReason = "content-change",
  ): boolean => {
    requestInputBoxSync(reason);
    return false;
  };

  const scheduleDeferredLayoutMeasurement = (
    reason: LayoutSyncReason,
    options: {
      paragraphIds?: string[];
      resolveWhenDone?: boolean;
      blockHeightScope?: "all" | "visible";
    } = {},
  ): Promise<void> | null => {
    if (options.paragraphIds && options.paragraphIds.length > 0) {
      setMeasuredParagraphLayouts(
        (current): Record<string, EditorLayoutParagraph> =>
          normalizeParagraphLayouts(current, options.paragraphIds ?? []),
      );
      bumpLayoutMetricsEpoch();
    }
    requestInputBoxSync(reason);
    return options.resolveWhenDone ? Promise.resolve() : null;
  };

  const applyInvalidation = (invalidation: LayoutInvalidation): void => {
    if (props.isImporting?.()) {
      return;
    }

    if (invalidation.dirtyAll || invalidation.structureChanged) {
      setMeasuredBlockHeights({});
      setMeasuredParagraphLayouts({});
      bumpLayoutMetricsEpoch();
    } else if ((invalidation.dirtyParagraphIds?.length ?? 0) > 0) {
      const dirtyIds = invalidation.dirtyParagraphIds ?? [];
      setMeasuredParagraphLayouts(
        (current): Record<string, EditorLayoutParagraph> =>
          normalizeParagraphLayouts(current, dirtyIds),
      );
      bumpLayoutMetricsEpoch();
    }

    const layoutChanged =
      invalidation.dirtyAll === true ||
      invalidation.structureChanged === true ||
      (invalidation.dirtyParagraphIds?.length ?? 0) > 0;
    requestInputBoxSync(layoutChanged ? "content-change" : "selection");
  };

  const stabilizeLayoutAfterImport = async (): Promise<void> => {
    setMeasuredBlockHeights({});
    setMeasuredParagraphLayouts({});
    bumpLayoutMetricsEpoch();

    await new Promise<void>((resolve): void => {
      scheduleFrame((): void => resolve());
    });

    requestInputBoxSync("import");
  };

  createEffect((): void => {
    props.state.selection.anchor.paragraphId;
    props.state.selection.anchor.runId;
    props.state.selection.anchor.offset;
    props.state.selection.focus.paragraphId;
    props.state.selection.focus.runId;
    props.state.selection.focus.offset;
    requestInputBoxSync("selection");
  });

  let lastLayoutDocument = props.state.document;
  createEffect((): void => {
    const document = props.state.document;
    props.state.activeSectionIndex;
    props.state.activeZone;
    const documentChanged = document !== lastLayoutDocument;
    lastLayoutDocument = document;
    if (props.isImporting?.()) {
      return;
    }
    requestInputBoxSync(documentChanged ? "content-change" : "view");
  });

  // The markup toggle is a view flag: flip the overlay without an edit. Show
  // Markup filters are view flags too, so re-project the painted boxes when a
  // category or reviewer changes; the revision data itself is untouched.
  createEffect((): void => {
    props.state.showRevisionMarkup;
    props.state.showMarkupInsertions;
    props.state.showMarkupDeletions;
    props.state.showMarkupComments;
    props.state.showMarkupFormatting;
    props.state.markupAuthors;
    requestInputBoxSync("view");
  });

  // Display for Review re-projects the document; flip layout with the mode.
  createEffect((): void => {
    props.state.reviewDisplayMode;
    requestInputBoxSync("view");
  });

  createEffect((): void => {
    const viewport = props.viewportRef();
    if (!viewport) {
      return;
    }

    const handleViewportScroll = (): void => {
      requestInputBoxSync("scroll");
    };
    const handleWindowResize = (): void => {
      requestInputBoxSync("resize");
    };

    viewport.addEventListener("scroll", handleViewportScroll, {
      passive: true,
    });
    window.addEventListener("resize", handleWindowResize);

    onCleanup((): void => {
      viewport.removeEventListener("scroll", handleViewportScroll);
      window.removeEventListener("resize", handleWindowResize);
    });
  });

  const clearPreferredColumn = (): null => setPreferredColumnX(null);

  const onCleanupHook = (): void => {
    syncRequestId += 1;
    clearReportedCaretCause();
    canvasSnapshotProvider.clear();
  };

  return {
    measuredBlockHeights,
    measuredParagraphLayouts,
    documentLayout,
    canvasSnapshotProvider,
    inputBox,
    selectionBoxes,
    commentHighlights,
    revisionMarkupBoxes,
    changeBarBoxes,
    selectedImageBox,
    selectedFloatingAnchor,
    selectedTextBoxBox,
    selectedTableBox,
    caretBox,
    caretOpacity,
    paintedCaretBox,
    reportCaretCause,
    caretHint: (): CaretVisualHint | undefined => caretVisualHint,
    reportCaretVisualHint,
    preferredColumnX,
    setPreferredColumnX,
    clearPreferredColumn,
    requestInputBoxSync,
    scheduleDeferredLayoutMeasurement,
    stabilizeLayoutAfterImport,
    syncMeasuredLayoutMetrics,
    syncInputBox,
    setMeasuredBlockHeights,
    setMeasuredParagraphLayouts,
    applyInvalidation,
    onCleanupHook,
  };
}
