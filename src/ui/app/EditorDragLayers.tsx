import { Show } from "solid-js";
import { DropCaret } from "@/ui/components/DropCaret.js";
import type { EditorLayoutDocument, EditorState } from "@/core/model.js";
import type { CanvasLayoutSnapshotProvider } from "@/ui/canvas/canvasLayoutSnapshotProvider.js";
import type { createEditorImageOperations } from "@/app/controllers/useEditorImageOperations.js";
import type { createEditorTableResize } from "@/app/controllers/useEditorTableResize.js";
import type { createEditorTableCornerResize } from "@/app/controllers/useEditorTableCornerResize.js";
import type { createEditorTableDrag } from "@/app/controllers/useEditorTableDrag.js";
import type { createEditorTextDrag } from "@/app/controllers/useEditorTextDrag.js";
import { JSX } from "solid-js";

export interface EditorDragLayersProps {
  state: EditorState;
  surfaceRef: HTMLDivElement | undefined;
  documentLayout: () => EditorLayoutDocument;
  snapshotProvider: CanvasLayoutSnapshotProvider;
  zoomFactor?: () => number;
  tableResize: ReturnType<typeof createEditorTableResize>;
  tableCornerResize: ReturnType<typeof createEditorTableCornerResize>;
  imageOps: ReturnType<typeof createEditorImageOperations>;
  tableDrag: ReturnType<typeof createEditorTableDrag>;
  textDrag: ReturnType<typeof createEditorTextDrag>;
}

/**
 * Presentational floating layers that visualize active drag/resize gestures:
 * the table resize guide, image/table drag ghosts and the various drop carets.
 * Holds no editor logic — it only binds gesture controller state to DOM.
 */
export function EditorDragLayers(props: EditorDragLayersProps): JSX.Element {
  return (
    <>
      <Show when={props.tableResize.resizing()}>
        {(resizing): JSX.Element => (
          <div
            class="oasis-editor-table-resize-guide"
            classList={{
              "oasis-editor-table-resize-guide-column":
                resizing().type === "column",
              "oasis-editor-table-resize-guide-row": resizing().type === "row",
            }}
            style={{
              ...(resizing().type === "column"
                ? {
                    left: `${resizing().currentPos}px`,
                    top: `${resizing().guideBounds.top}px`,
                    width: "0px",
                    height: `${resizing().guideBounds.height}px`,
                  }
                : {
                    left: `${resizing().guideBounds.left}px`,
                    top: `${resizing().currentPos}px`,
                    width: `${resizing().guideBounds.width}px`,
                    height: "0px",
                  }),
            }}
          />
        )}
      </Show>

      <Show when={props.tableCornerResize.previewRect()}>
        {(rect): JSX.Element => (
          <div
            class="oasis-editor-table-resize-outline"
            style={{
              left: `${rect().left}px`,
              top: `${rect().top}px`,
              width: `${rect().width}px`,
              height: `${rect().height}px`,
            }}
          />
        )}
      </Show>

      <Show
        when={props.imageOps.dragging() && props.imageOps.draggedImageInfo()}
      >
        {(info): JSX.Element => (
          <img
            src={info().src}
            class="oasis-editor-image-ghost"
            style={{
              width: `${info().width}px`,
              height: `${info().height}px`,
              left: `${
                props.imageOps.mousePos().x -
                info().offsetX +
                (info().snapOffsetX ?? 0)
              }px`,
              top: `${
                props.imageOps.mousePos().y -
                info().offsetY +
                (info().snapOffsetY ?? 0)
              }px`,
              // OT-B05: the ghost must match the painted object, including
              // its rotation, around the same center.
              transform:
                info().rotation === undefined || info().rotation === 0
                  ? undefined
                  : `rotate(${info().rotation}deg)`,
              "transform-origin": "center",
            }}
          />
        )}
      </Show>

      <Show when={props.imageOps.snapGuides()}>
        {(guides): JSX.Element => (
          <>
            <Show when={guides().vertical}>
              {(line): JSX.Element => (
                <div
                  class="oasis-editor-object-snap-guide oasis-editor-object-snap-guide-vertical"
                  style={{
                    left: `${line().left}px`,
                    top: `${line().top}px`,
                    height: `${line().height}px`,
                  }}
                />
              )}
            </Show>
            <Show when={guides().horizontal}>
              {(line): JSX.Element => (
                <div
                  class="oasis-editor-object-snap-guide oasis-editor-object-snap-guide-horizontal"
                  style={{
                    top: `${line().top}px`,
                    left: `${line().left}px`,
                    width: `${line().width}px`,
                  }}
                />
              )}
            </Show>
          </>
        )}
      </Show>

      <Show
        when={props.tableDrag.dragging() && props.tableDrag.draggedTableInfo()}
      >
        {(info): JSX.Element => (
          <div
            class="oasis-editor-table-ghost"
            style={{
              width: `${info().width}px`,
              height: `${info().height}px`,
              left: `${props.tableDrag.mousePos().x - info().offsetX}px`,
              top: `${props.tableDrag.mousePos().y - info().offsetY}px`,
            }}
          />
        )}
      </Show>

      <Show
        when={props.tableDrag.dragging() && props.tableDrag.dropTargetPos()}
      >
        {(pos): JSX.Element => (
          <DropCaret
            surfaceRef={props.surfaceRef}
            state={props.state}
            documentLayout={props.documentLayout}
            snapshotProvider={props.snapshotProvider}
            zoomFactor={props.zoomFactor}
            targetPos={pos}
          />
        )}
      </Show>

      <Show when={props.imageOps.dragging() && props.imageOps.dropTargetPos()}>
        {(pos): JSX.Element => (
          <DropCaret
            surfaceRef={props.surfaceRef}
            state={props.state}
            documentLayout={props.documentLayout}
            snapshotProvider={props.snapshotProvider}
            zoomFactor={props.zoomFactor}
            targetPos={pos}
          />
        )}
      </Show>

      <Show when={props.textDrag.dragging() && props.textDrag.dropTargetPos()}>
        {(pos): JSX.Element => (
          <DropCaret
            surfaceRef={props.surfaceRef}
            state={props.state}
            documentLayout={props.documentLayout}
            snapshotProvider={props.snapshotProvider}
            zoomFactor={props.zoomFactor}
            targetPos={pos}
            pointerPos={props.textDrag.pointerPos}
            caretViewport={props.textDrag.caretViewport}
          />
        )}
      </Show>
    </>
  );
}
