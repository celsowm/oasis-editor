import type { EditorState } from "@/core/model.js";

/** Presentation-only toggle: show hidden text on the canvas. */
export function setShowHiddenText(
  state: EditorState,
  show: boolean,
): EditorState {
  return state.showHiddenText === show
    ? state
    : { ...state, showHiddenText: show };
}

export function getShowHiddenText(state: EditorState): boolean {
  return state.showHiddenText === true;
}
