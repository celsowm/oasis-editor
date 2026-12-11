import type { SurfaceHit } from "./CanvasHitTestService.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotInlineTextBox,
  CanvasSnapshotLine,
  CanvasSnapshotPage,
  CanvasSnapshotParagraph,
  CanvasSnapshotSlot,
} from "./CanvasLayoutSnapshot.js";
import type { EditorEditingZone, EditorState } from "@/core/model.js";

/** Records a canvas hit-test miss for debugging purposes. */
export interface CanvasDebugMissEvent {
  timestamp: number;
  reason: string;
  clientX: number;
  clientY: number;
}

/** Snapshot of a single canvas hit-test result. */
export interface CanvasDebugHitSnapshot {
  timestamp: number;
  zone: SurfaceHit["zone"];
  paragraphId: string;
  paragraphOffset: number;
  source: SurfaceHit["source"];
  missReason?: string;
  resolvedFromParagraph: boolean;
}

/** Debug snapshot of the full canvas layout. */
export interface CanvasDebugLayoutSnapshot {
  surfaceRect: { left: number; top: number; width: number; height: number };
  pages: Array<{
    index: number;
    left: number;
    top: number;
    width: number;
    height: number;
    bodyTop: number;
    bodyBottom: number;
  }>;
  paragraphs: Array<{
    paragraphId: string;
    paragraphIndex: number;
    zone: CanvasSnapshotParagraph["zone"];
    pageIndex: number;
    startOffset: number;
    endOffset: number;
    textLength: number;
    left: number;
    top: number;
    width: number;
    height: number;
    lines: Array<{
      startOffset: number;
      endOffset: number;
      top: number;
      height: number;
      slots: Array<{
        offset: number;
        left: number;
        top: number;
        height: number;
      }>;
    }>;
    tableCell?: {
      tableId: string;
      rowIndex: number;
      cellIndex: number;
      left: number;
      top: number;
      width: number;
      height: number;
    };
    verticalMode?: CanvasSnapshotParagraph["verticalMode"];
  }>;
  inlineImages: Array<{
    paragraphId: string;
    paragraphIndex: number;
    zone: EditorEditingZone;
    pageIndex: number;
    startOffset: number;
    endOffset: number;
    left: number;
    top: number;
    width: number;
    height: number;
  }>;
  floatingImages: Array<{
    paragraphId: string;
    paragraphIndex: number;
    zone: EditorEditingZone;
    pageIndex: number;
    startOffset: number;
    endOffset: number;
    left: number;
    top: number;
    width: number;
    height: number;
    rotation?: number;
    behindDoc?: boolean;
  }>;
  floatingTextBoxes: Array<{
    paragraphId: string;
    paragraphIndex: number;
    zone: EditorEditingZone;
    pageIndex: number;
    startOffset: number;
    endOffset: number;
    left: number;
    top: number;
    width: number;
    height: number;
    rotation?: number;
    behindDoc?: boolean;
  }>;
  inlineTextBoxes: Array<{
    paragraphId: string;
    paragraphIndex: number;
    zone: EditorEditingZone;
    pageIndex: number;
    startOffset: number;
    endOffset: number;
    left: number;
    top: number;
    width: number;
    height: number;
    rotation?: number;
  }>;
  unsupportedRegions: Array<{
    pageIndex: number;
    zone: EditorEditingZone;
    left: number;
    top: number;
    width: number;
    height: number;
    reason: string;
  }>;
}

/**
 * Engine 3.1 (§23) interaction diagnostics: the owning gesture mode, the
 * transient preview presence, and the visible owned-cursor claim. Opt-in
 * only (the whole API exists solely under `VITE_OASIS_CANVAS_DEBUG=1`);
 * carries no document content.
 */
export interface CanvasDebugInteractionState {
  /** Coordinator mode owning the editor's gesture slot, or null. */
  activeMode: string | null;
  /** Whether a transient drag preview is currently recorded. */
  hasPreview: boolean;
  /** Visible owned cursor (document-level stack top), or null. */
  cursor: string | null;
}

/** Debug API for inspecting canvas hit-testing and layout, exposed on `window.__oasisCanvasDebug`. */
export interface OasisCanvasDebugApi {
  /** @returns The most recent hit-test result, or null. */
  getLastHit: () => CanvasDebugHitSnapshot | null;
  /** @returns A snapshot of the current layout, or null. */
  getLayoutSnapshot: () => CanvasDebugLayoutSnapshot | null;
  /** @returns A snapshot of the current selection, or null. */
  getSelection: () => CanvasDebugSelectionSnapshot | null;
  /** @returns All recorded miss events. */
  getMissEvents: () => CanvasDebugMissEvent[];
  /** Clears all recorded miss events. */
  clearMissEvents: () => void;
  /** @returns Interaction-owner diagnostics, or null when unregistered. */
  getInteractionState: () => CanvasDebugInteractionState | null;
}

let interactionStateProvider: (() => CanvasDebugInteractionState) | null = null;

/**
 * Registers the interaction-state provider for the debug API (last
 * mounted editor wins; debug builds only). `OasisEditorApp` registers its
 * coordinator/preview/cursor readers and unregisters on cleanup.
 */
export function registerCanvasDebugInteractionProvider(
  provider: (() => CanvasDebugInteractionState) | null,
): void {
  interactionStateProvider = provider;
}

declare global {
  interface Window {
    __oasisCanvasDebug?: OasisCanvasDebugApi;
  }
}

let installed = false;
let lastHit: CanvasDebugHitSnapshot | null = null;
let lastLayoutSnapshot: CanvasDebugLayoutSnapshot | null = null;
let lastSelectionSnapshot: CanvasDebugSelectionSnapshot | null = null;
let missEvents: CanvasDebugMissEvent[] = [];

/** Debug snapshot of the editor selection state. */
export interface CanvasDebugSelectionSnapshot {
  anchor: {
    paragraphId: string;
    runId: string;
    offset: number;
  };
  focus: {
    paragraphId: string;
    runId: string;
    offset: number;
  };
  activeZone: EditorEditingZone;
  activeSectionIndex: number;
}

type CanvasDebugSnapshotLine =
  CanvasDebugLayoutSnapshot["paragraphs"][number]["lines"][number];
type CanvasDebugSnapshotPage = CanvasDebugLayoutSnapshot["pages"][number];

function cloneSlots(
  slots: CanvasSnapshotSlot[],
): { offset: number; left: number; top: number; height: number }[] {
  return slots.map(
    (slot): { offset: number; left: number; top: number; height: number } => ({
      offset: slot.offset,
      left: slot.left,
      top: slot.top,
      height: slot.height,
    }),
  );
}

function cloneLines(lines: CanvasSnapshotLine[]): CanvasDebugSnapshotLine[] {
  return lines.map((line) => ({
    startOffset: line.startOffset,
    endOffset: line.endOffset,
    top: line.top,
    height: line.height,
    slots: cloneSlots(line.slots),
  }));
}

function clonePages(pages: CanvasSnapshotPage[]): CanvasDebugSnapshotPage[] {
  return pages.map((page) => ({
    index: page.index,
    left: page.left,
    top: page.top,
    width: page.width,
    height: page.height,
    bodyTop: page.bodyTop,
    bodyBottom: page.bodyBottom,
  }));
}

function cloneLayoutSnapshot(
  snapshot: CanvasLayoutSnapshot,
): CanvasDebugLayoutSnapshot {
  return {
    surfaceRect: {
      left: snapshot.surfaceRect.left,
      top: snapshot.surfaceRect.top,
      width: snapshot.surfaceRect.width,
      height: snapshot.surfaceRect.height,
    },
    pages: clonePages(snapshot.pages),
    paragraphs: snapshot.paragraphs.map((paragraph) => ({
      paragraphId: paragraph.paragraphId,
      paragraphIndex: paragraph.paragraphIndex,
      zone: paragraph.zone,
      pageIndex: paragraph.pageIndex,
      startOffset: paragraph.startOffset,
      endOffset: paragraph.endOffset,
      textLength: paragraph.textLength,
      left: paragraph.left,
      top: paragraph.top,
      width: paragraph.width,
      height: paragraph.height,
      lines: cloneLines(paragraph.lines),
      tableCell: paragraph.tableCell
        ? {
            tableId: paragraph.tableCell.tableId,
            rowIndex: paragraph.tableCell.rowIndex,
            cellIndex: paragraph.tableCell.cellIndex,
            left: paragraph.tableCell.left,
            top: paragraph.tableCell.top,
            width: paragraph.tableCell.width,
            height: paragraph.tableCell.height,
          }
        : undefined,
      verticalMode: paragraph.verticalMode,
    })),
    inlineImages: snapshot.inlineImages.map((image) => ({
      paragraphId: image.paragraphId,
      paragraphIndex: image.paragraphIndex,
      zone: image.zone,
      pageIndex: image.pageIndex,
      startOffset: image.startOffset,
      endOffset: image.endOffset,
      left: image.left,
      top: image.top,
      width: image.width,
      height: image.height,
    })),
    floatingImages: snapshot.floatingImages.map((image) => ({
      paragraphId: image.paragraphId,
      paragraphIndex: image.paragraphIndex,
      zone: image.zone,
      pageIndex: image.pageIndex,
      startOffset: image.startOffset,
      endOffset: image.endOffset,
      left: image.left,
      top: image.top,
      width: image.width,
      height: image.height,
      rotation: image.rotation,
      behindDoc: image.behindDoc,
    })),
    floatingTextBoxes: snapshot.floatingTextBoxes.map((box) => ({
      paragraphId: box.paragraphId,
      paragraphIndex: box.paragraphIndex,
      zone: box.zone,
      pageIndex: box.pageIndex,
      startOffset: box.startOffset,
      endOffset: box.endOffset,
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
      rotation: box.rotation,
      behindDoc: box.behindDoc,
    })),
    inlineTextBoxes: snapshot.inlineTextBoxes.map(
      (box: CanvasSnapshotInlineTextBox) => ({
        paragraphId: box.paragraphId,
        paragraphIndex: box.paragraphIndex,
        zone: box.zone,
        pageIndex: box.pageIndex,
        startOffset: box.startOffset,
        endOffset: box.endOffset,
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        rotation: box.rotation,
      }),
    ),
    unsupportedRegions: snapshot.unsupportedRegions.map((region) => ({
      ...region,
    })),
  };
}

function isCanvasDebugEnabled(): boolean {
  const viteEnv =
    (import.meta as { env?: Record<string, string | boolean | undefined> })
      .env ?? {};
  const processEnv =
    (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {};
  return (
    viteEnv.DEV === true ||
    viteEnv.MODE === "test" ||
    processEnv.NODE_ENV === "test" ||
    viteEnv.VITE_OASIS_CANVAS_DEBUG === "1"
  );
}

function buildApi(): OasisCanvasDebugApi {
  return {
    getLastHit: () => (lastHit ? { ...lastHit } : null),
    getLayoutSnapshot: () =>
      lastLayoutSnapshot
        ? {
            ...lastLayoutSnapshot,
            surfaceRect: { ...lastLayoutSnapshot.surfaceRect },
            pages: lastLayoutSnapshot.pages.map((page) => ({ ...page })),
            paragraphs: lastLayoutSnapshot.paragraphs.map((paragraph) => ({
              ...paragraph,
              lines: paragraph.lines.map((line) => ({
                ...line,
                slots: line.slots.map(
                  (
                    slot,
                  ): {
                    offset: number;
                    left: number;
                    top: number;
                    height: number;
                  } => ({ ...slot }),
                ),
              })),
              tableCell: paragraph.tableCell
                ? { ...paragraph.tableCell }
                : undefined,
            })),
            inlineImages: lastLayoutSnapshot.inlineImages.map((image) => ({
              ...image,
            })),
            floatingImages: lastLayoutSnapshot.floatingImages.map((image) => ({
              ...image,
            })),
            floatingTextBoxes: lastLayoutSnapshot.floatingTextBoxes.map(
              (box) => ({ ...box }),
            ),
            inlineTextBoxes: lastLayoutSnapshot.inlineTextBoxes.map((box) => ({
              ...box,
            })),
            unsupportedRegions: lastLayoutSnapshot.unsupportedRegions.map(
              (region) => ({
                ...region,
              }),
            ),
          }
        : null,
    getSelection: () =>
      lastSelectionSnapshot
        ? {
            anchor: { ...lastSelectionSnapshot.anchor },
            focus: { ...lastSelectionSnapshot.focus },
            activeZone: lastSelectionSnapshot.activeZone,
            activeSectionIndex: lastSelectionSnapshot.activeSectionIndex,
          }
        : null,
    getMissEvents: (): {
      timestamp: number;
      reason: string;
      clientX: number;
      clientY: number;
    }[] =>
      missEvents.map(
        (
          entry,
        ): {
          timestamp: number;
          reason: string;
          clientX: number;
          clientY: number;
        } => ({ ...entry }),
      ),
    clearMissEvents: (): void => {
      missEvents = [];
    },
    getInteractionState: (): CanvasDebugInteractionState | null =>
      interactionStateProvider ? interactionStateProvider() : null,
  };
}

/** Synchronizes visibility of the canvas debug API on `window.__oasisCanvasDebug`. */
export function syncCanvasDebugApiVisibility(): void {
  if (typeof window === "undefined") {
    return;
  }
  if (!isCanvasDebugEnabled()) {
    if (installed) {
      delete window.__oasisCanvasDebug;
      installed = false;
    }
    return;
  }
  if (!installed) {
    window.__oasisCanvasDebug = buildApi();
    installed = true;
  }
}

/** Records a canvas hit-test result for debugging. */
export function recordCanvasDebugHit(hit: SurfaceHit | null): void {
  if (!installed || !hit) {
    return;
  }
  lastHit = {
    timestamp: Date.now(),
    zone: hit.zone,
    paragraphId: hit.paragraphId,
    paragraphOffset: hit.paragraphOffset,
    source: hit.source,
    missReason: hit.missReason,
    resolvedFromParagraph: hit.resolvedFromParagraph,
  };
}

/** Records a layout snapshot for canvas debugging. */
export function recordCanvasDebugLayoutSnapshot(
  snapshot: CanvasLayoutSnapshot | null,
): void {
  if (!installed) {
    return;
  }
  lastLayoutSnapshot = snapshot ? cloneLayoutSnapshot(snapshot) : null;
}

/** Records the current selection state for canvas debugging. */
export function recordCanvasDebugSelection(state: EditorState): void {
  if (!installed) {
    return;
  }
  lastSelectionSnapshot = {
    anchor: {
      paragraphId: state.selection.anchor.paragraphId,
      runId: state.selection.anchor.runId,
      offset: state.selection.anchor.offset,
    },
    focus: {
      paragraphId: state.selection.focus.paragraphId,
      runId: state.selection.focus.runId,
      offset: state.selection.focus.offset,
    },
    activeZone: state.activeZone ?? "main",
    activeSectionIndex: state.activeSectionIndex ?? 0,
  };
}

/** Records a canvas hit-test miss event for debugging. */
export function recordCanvasDebugMissEvent(
  reason: string,
  details: { clientX: number; clientY: number },
): void {
  if (!installed) {
    return;
  }
  missEvents = [
    ...missEvents,
    {
      timestamp: Date.now(),
      reason,
      clientX: details.clientX,
      clientY: details.clientY,
    },
  ];
}
