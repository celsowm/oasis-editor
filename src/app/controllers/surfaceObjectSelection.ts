import {
  type EditorParagraphNode,
  type EditorState,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { setSelection } from "@/core/commands/selection.js";
import { selectSmartArtNode } from "@/core/commands/nativeSmartArtSelection.js";
import { canEditSelectedNativeChartData } from "@/core/commands/nativeChartData.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
import type { UseEditorSurfaceEventsProps } from "./surfaceEventTypes.js";
import { resolveSurfaceSelection } from "./surfaceSelection.js";
import { isTouch } from "./surfaceGesture.js";

type ObjectDeps = Pick<
  UseEditorSurfaceEventsProps,
  | "applyState"
  | "getParagraphById"
  | "reportCaretVisualHint"
  | "focusInputAfterPointerSelection"
  | "imageOps"
  | "textBoxOps"
  | "chartMoveOps"
  | "openNativeChartData"
>;

export function selectSurfaceObject(
  deps: ObjectDeps,
  state: EditorState,
  hit: SurfaceHit,
  paragraph: EditorParagraphNode | undefined,
  event: PointerEvent,
  clickDetail: number,
  stopDragging: () => void,
): boolean {
  const diagram = paragraph ? (hit.smartArt ?? hit.chart) : undefined;
  const object = diagram ?? hit.textBox ?? hit.image;
  if (!object) return false;
  const owner = diagram
    ? paragraph
    : deps.getParagraphById(state.document, object.paragraphId);
  if (!owner) {
    deps.focusInputAfterPointerSelection();
    return true;
  }
  const start = paragraphOffsetToPosition(owner, object.startOffset);
  const end = paragraphOffsetToPosition(owner, object.endOffset);
  const selection = setSelection(state, { anchor: start, focus: end });
  const selected =
    diagram && hit.smartArt
      ? selectSmartArtNode(selection, hit.smartArt.nodeId)
      : selection;
  deps.applyState(resolveSurfaceSelection(state, hit.zone, selected, start));
  deps.reportCaretVisualHint?.({
    paragraphId: hit.paragraphId,
    offset: object.startOffset,
    top: object.top,
    pageIndex: object.pageIndex,
    ...(diagram?.tableCellKey ? { tableCellKey: diagram.tableCellKey } : {}),
  });
  stopDragging();

  // On touch the selection is committed at pointerup, after the browser has
  // resolved the gesture. Only mouse and pen can start an object drag here.
  if (!isTouch(event)) {
    if (diagram) {
      deps.focusInputAfterPointerSelection();
      if (hit.smartArt) return true;
      if (
        clickDetail === 2 &&
        deps.openNativeChartData &&
        canEditSelectedNativeChartData({ ...selection, activeZone: hit.zone })
      ) {
        deps.openNativeChartData();
      } else if (diagram.floating) {
        deps.chartMoveOps?.startFloatingChartMove(
          diagram.paragraphId,
          diagram.startOffset,
          event as PointerEvent & { currentTarget: HTMLElement },
        );
      }
      return true;
    }
    if (hit.textBox) {
      deps.textBoxOps?.startTextBoxBodyDrag(
        object.paragraphId,
        object.startOffset,
        event,
      );
    } else {
      deps.imageOps.startImageDrag(
        object.paragraphId,
        object.startOffset,
        event,
        {
          left: object.left,
          top: object.top,
          width: object.width,
          height: object.height,
        },
      );
    }
  }
  deps.focusInputAfterPointerSelection();
  return true;
}
