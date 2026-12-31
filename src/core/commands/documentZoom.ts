import type { EditorState } from "@/core/model.js";
import { clampZoom, type EditorZoomFitMode } from "@/core/zoom.js";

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

/** Store or clear the document's saved fit mode. */
export function setDocumentZoomFitMode(
  state: EditorState,
  mode: EditorZoomFitMode | null,
): EditorState {
  const current = state.document.settings?.zoomFitMode;
  if (current === (mode ?? undefined)) return state;
  const nextSettings = { ...state.document.settings };
  if (mode) nextSettings.zoomFitMode = mode;
  else delete nextSettings.zoomFitMode;
  return {
    ...state,
    document: {
      ...state.document,
      settings: nextSettings,
    },
  };
}
