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
import { canvasTextMeasurer } from "@/ui/canvas/canvasTextMeasurer.js";
import { createLayoutIdentityStabilizer } from "@/ui/layoutIdentity.js";
import { type CaretMotionPreferences } from "@/ui/caret/caretOptions.js";
import { CaretPresentation } from "@/ui/caret/CaretPresentation.js";
import {
  createCaretPresentationAdapter,
  createDefaultScheduler,
} from "@/ui/caret/CaretPresentationAdapter.js";
import type { CaretCause } from "@/ui/caret/caretTiming.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
import type {
  CaretBox,
  ChangeBarBox,
  CommentHighlightBox,
  InputBox,
  RevisionMarkupBox,
  SelectionBox,
} from "@/ui/editorUiTypes.js";
import type {
  SelectedImageSelectionBox,
  SelectedTextBoxSelectionBox,
  SelectedTableBox,
} from "@/ui/canvas/CanvasSelectionGeometry.js";

interface UseEditorLayoutProps {
  state: EditorState;
  surfaceRef: () => HTMLDivElement | undefined;
  viewportRef: () => HTMLDivElement | undefined;
  isImporting?: () => boolean;
  /** Current visual zoom factor; the snapshot stays zoom-invariant. */
  zoomFactor?: () => number;
}

type LayoutSyncReason =
  "selection" | "scroll" | "content-change" | "resize" | "import";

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
  // CARET-05/06: the presentation controller is the sole caret painter.
  // Preferences are optional and backward-compatible (CARET-09).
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
  const caretPresentation = new CaretPresentation(
    {} satisfies CaretMotionPreferences,
  );
  const caretAdapter = createCaretPresentationAdapter(
    caretPresentation,
    createDefaultScheduler(),
  );
  caretAdapter.setListener((look): void => {
    setCaretOpacity(look.opacity);
    setPaintedCaretBox({
      left: look.bar.start.x - caretSurfaceOrigin.left,
      top: look.bar.start.y - caretSurfaceOrigin.top,
      height: Math.max(1, look.bar.end.y - look.bar.start.y),
      visible: caretBox().visible,
    });
  });
  onCleanup((): void => caretAdapter.dispose());

  let reportedCaretCause: CaretCause | undefined;
  const reportCaretCause = (cause: CaretCause): void => {
    reportedCaretCause = cause;
  };

  const causeForSyncReason = (reason: LayoutSyncReason): CaretCause => {
    switch (reason) {
      case "scroll":
        return "scroll";
      case "content-change":
        return "typing";
      case "resize":
      case "import":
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

  let syncRequestId = 0;

  const syncInputBox = (reason: LayoutSyncReason = "selection"): void => {
    const surface = props.surfaceRef();
    if (!surface) {
      setSelectionBoxes([]);
      setCommentHighlights([]);
      setRevisionMarkupBoxes([]);
      setChangeBarBoxes([]);
      setSelectedImageBox(null);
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
      return;
    }

    const snapshot = canvasSnapshotProvider.getCanvasLayoutSnapshot({
      surface,
      state: props.state,
      documentLayout: documentLayout(),
      zoomFactor: props.zoomFactor?.(),
    });
    if (!snapshot) {
      setSelectionBoxes([]);
      setCommentHighlights([]);
      setRevisionMarkupBoxes([]);
      setChangeBarBoxes([]);
      setSelectedImageBox(null);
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
      return;
    }

    // In resolved (final/original/simple) views the geometry of the raw
    // document no longer describes the painted document, so selection/caret
    // overlays and inline revision/comment decorations are hidden; the panel
    // remains usable. Simple Markup is the exception for decorations: it paints
    // margin change bars computed from the *projected* snapshot's line geometry
    // (the projected paragraphs keep the raw document's ids).
    const mode = props.state.reviewDisplayMode ?? "all";
    if (mode !== "all") {
      setSelectionBoxes([]);
      setSelectedImageBox(null);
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
      return;
    }

    const geometry = computeCanvasSelectionGeometry(
      snapshot,
      props.state,
      caretVisualHint,
    );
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
    setSelectedTextBoxBox(geometry.selectedTextBoxBox);
    setSelectedTableBox(geometry.selectedTableBox);
    setInputBox(geometry.inputBox);
    setCaretBox(geometry.caretBox);
    caretVisualHint = undefined;
    caretSurfaceOrigin = {
      left: snapshot.surfaceRect.left,
      top: snapshot.surfaceRect.top,
    };
    if (geometry.caretBox.visible) {
      const box = geometry.caretBox;
      const originX = snapshot.surfaceRect.left;
      const originY = snapshot.surfaceRect.top;
      caretAdapter.place({
        bar: {
          start: { x: box.left + originX, y: box.top + originY },
          end: { x: box.left + originX, y: box.top + originY + box.height },
        },
        cause: reportedCaretCause ?? causeForSyncReason(reason),
        visible: true,
        onscreen: true,
        viewKey: `zoom:${props.zoomFactor?.() ?? 1}`,
        documentId: props.state.document.id,
        viewport: {
          left: originX,
          top: originY,
          right: originX + snapshot.surfaceRect.width,
          bottom: originY + snapshot.surfaceRect.height,
        },
      });
      reportedCaretCause = undefined;
    }
  };

  const requestInputBoxSync = (
    reason: LayoutSyncReason = "selection",
  ): void => {
    const requestId = ++syncRequestId;
    queueMicrotask((): void => {
      if (requestId !== syncRequestId) {
        return;
      }
      syncInputBox(reason);
    });
  };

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

    requestInputBoxSync("content-change");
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

  createEffect((): void => {
    props.state.document;
    props.state.activeSectionIndex;
    props.state.activeZone;
    if (props.isImporting?.()) {
      return;
    }
    requestInputBoxSync("content-change");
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
    requestInputBoxSync("content-change");
  });

  // Display for Review re-projects the document; flip layout with the mode.
  createEffect((): void => {
    props.state.reviewDisplayMode;
    requestInputBoxSync("content-change");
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
    selectedTextBoxBox,
    selectedTableBox,
    caretBox,
    caretOpacity,
    paintedCaretBox,
    reportCaretCause,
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
