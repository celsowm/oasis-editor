import type {
  EditorState,
  EditorParagraphNode,
  EditorMathExpression,
} from "@/core/model.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import type { InteractionCoordinator } from "./interactionCoordinator.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
export interface UseEditorSurfaceEventsProps {
  state: () => EditorState;
  applyState: (newState: EditorState) => void;
  tableResize: { handlePointerDown: (event: PointerEvent) => boolean };
  imageOps: {
    stopImageDrag: () => void;
    stopImageResize: () => void;
    startImageDrag: (
      paragraphId: string,
      paragraphOffset: number,
      event: PointerEvent,
      pointerBounds?: {
        left: number;
        top: number;
        width: number;
        height: number;
      },
    ) => void;
  };
  /** Floating text box body drag; absent keeps click-to-select only. */
  textBoxOps?: {
    startTextBoxBodyDrag: (
      paragraphId: string,
      paragraphOffset: number,
      event: PointerEvent,
    ) => void;
  };
  /** Floating native chart body drag (OX-021 E4c3b); absent keeps select-only. */
  chartMoveOps?: {
    startFloatingChartMove: (
      paragraphId: string,
      startOffset: number,
      event: PointerEvent & { currentTarget: HTMLElement },
    ) => void;
  };
  clearPendingCaretTextStyle: () => void;
  /** Called after the final pointer selection has been committed to EditorState. */
  onSelectionFinalized?: () => void;
  clearPreferredColumn: () => void;
  scrollToLinkedParagraph?: (paragraphId: string) => void;
  /** Host hook for opening external drawing hyperlinks. Defaults to window.open. */
  openHyperlink?: (href: string) => void;
  resetTransactionGrouping: () => void;
  focusInputAfterPointerSelection: () => void;
  /** Synchronous focus, required for touch to raise the on-screen keyboard. */
  focusInputSync: () => void;
  /** Opens a proofing-only context menu for a logical touch hit (PF-07). */
  onEditorContextMenuAtPoint?: (clientX: number, clientY: number) => void;
  /**
   * Records the clicked painted occurrence of an object so the selection
   * overlay targets the same repeated instance (OT-02).
   */
  reportCaretVisualHint?: (hint: CaretVisualHint) => void;
  resolveSurfaceHitAtPoint: (
    clientX: number,
    clientY: number,
    context?: { forDrag?: boolean; pierce?: boolean },
  ) => SurfaceHit | null;
  getParagraphById: (
    doc: EditorState["document"],
    id: string,
  ) => EditorParagraphNode | undefined;
  textDrag?: {
    tryStartTextDrag: (event: PointerEvent, hit: SurfaceHit | null) => boolean;
  };
  /**
   * Editor-scoped interaction ownership (Engine 3.1 §4). Surface pointer
   * presses yield while another gesture owns the editor — the owning
   * press already passed through here when the slot was free, so any press
   * arriving during an active gesture is by definition a competing one.
   * Text selection itself does not acquire (it is the default path the
   * object/table controllers preempt during this dispatch).
   */
  interactionCoordinator?: InteractionCoordinator;
  logger: {
    debug: (msg: string) => void;
    info: (msg: string, payload?: unknown) => void;
  };
  openEquationDialog: (
    initial?: EditorMathExpression,
    targetRunId?: string,
  ) => void;
  /** Opens the data editor for a double-clicked editable authored chart. */
  openNativeChartData?: () => void;
}
