import type { EditorState } from "@/core/model.js";
import { clampZoom } from "@/core/zoom.js";

/** Read the document's saved editor zoom percentage, when it has one. */
export function getDocumentZoomPercent(state: EditorState): number | undefined {
  return state.document.settings?.zoomPercent;
}

/** Store the editor zoom percentage in document settings. */
export function setDocumentZoomPercent(
  state: EditorState,
  value: number,
): EditorState {
  const zoomPercent = clampZoom(value);
  if (state.document.settings?.zoomPercent === zoomPercent) return state;
  return {
    ...state,
    document: {
      ...state.document,
      settings: {
        ...state.document.settings,
        zoomPercent,
      },
    },
  };
}
