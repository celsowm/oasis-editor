import {
  createResizeSession,
  type ResizeSessionAdapter,
  type ResizeSessionDeps,
} from "@/app/controllers/createResizeSession.js";
import {
  resolvePlacedInstance,
  type PlacedObject,
} from "@/layoutProjection/objectScene.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/canvasSnapshotTypes.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import type { CaretBox } from "@/ui/editorUiTypes.js";
import type { DragPreviewStore } from "@/ui/canvas/dragPreview.js";

export interface DiagramInteractionDeps extends ResizeSessionDeps {
  isReadOnly: () => boolean;
  caretBox: () => CaretBox;
  caretHint: () => CaretVisualHint | undefined;
  getSnapshot: () => CanvasLayoutSnapshot | null;
}

export interface DiagramBox {
  paragraphId: string;
  startOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Match the caret's visual occurrence when a paragraph is laid out more than once. */
export function resolveDiagramBox(
  snapshot: CanvasLayoutSnapshot,
  objects: PlacedObject[] | undefined,
  selected: { paragraph: { id: string }; offset: number },
  hint: CaretVisualHint | undefined,
  previewStore: DragPreviewStore | undefined,
): DiagramBox | null {
  const entry = resolvePlacedInstance(
    (objects ?? []).filter(
      (object) =>
        object.paragraphId === selected.paragraph.id &&
        object.startOffset === selected.offset &&
        object.endOffset === selected.offset + 1,
    ),
    hint && hint.paragraphId === selected.paragraph.id
      ? {
          pageIndex: hint.pageIndex,
          columnIndex: hint.columnIndex,
          tableCellKey: hint.tableCellKey,
          top: hint.top,
        }
      : undefined,
  );
  if (!entry) return null;
  return diagramBox(snapshot, entry, previewStore);
}

/** Preview frames stay centred on the original object until the gesture commits. */
export function diagramBox(
  snapshot: CanvasLayoutSnapshot,
  entry: PlacedObject,
  previewStore: DragPreviewStore | undefined,
): DiagramBox {
  const preview = previewStore?.for(entry.paragraphId, entry.startOffset);
  const { bounds } = entry;
  const width = preview?.frame?.width ?? bounds.width;
  const height = preview?.frame?.height ?? bounds.height;
  return {
    paragraphId: entry.paragraphId,
    startOffset: entry.startOffset,
    left:
      bounds.left -
      snapshot.surfaceRect.left +
      (bounds.width - width) / 2 +
      (preview?.dx ?? 0),
    top:
      bounds.top -
      snapshot.surfaceRect.top +
      (bounds.height - height) / 2 +
      (preview?.dy ?? 0),
    width,
    height,
  };
}

export function createDiagramResize(
  deps: DiagramInteractionDeps,
  createAdapter: (
    maxWidth: ResizeSessionAdapter["getMaxWidth"],
  ) => ResizeSessionAdapter,
  getBox: () => DiagramBox | null,
): {
  start: (direction: ResizeHandleDirection, event: PointerEvent) => void;
  stop: () => void;
} {
  const session = createResizeSession(
    createAdapter((_state, paragraphId) =>
      Math.min(
        4096,
        deps.getSnapshot()?.paragraphsById.get(paragraphId)?.[0]?.width ?? 4096,
      ),
    ),
    deps,
  );
  const start = (
    direction: ResizeHandleDirection,
    event: PointerEvent,
  ): void => {
    const box = getBox();
    if (!box || deps.isReadOnly()) return;
    event.preventDefault();
    event.stopPropagation();
    session.start(
      box.paragraphId,
      box.startOffset,
      direction,
      event,
      deps.cloneState(deps.state),
      {
        center: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        width: box.width,
        height: box.height,
        rotationDeg: 0,
      },
    );
  };

  return { start, stop: session.stop };
}

/** Alt+Down enters an object. Unmodified arrows walk its elements. */
export function diagramElementStep(
  event: KeyboardEvent,
  hasSelection: boolean,
): 1 | -1 | 0 {
  if (!hasSelection) return event.altKey && event.key === "ArrowDown" ? 1 : 0;
  if (event.altKey || event.ctrlKey || event.metaKey) return 0;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") return 1;
  if (event.key === "ArrowLeft" || event.key === "ArrowUp") return -1;
  return 0;
}
