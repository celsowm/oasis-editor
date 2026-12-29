import type { EditorState } from "@/core/model.js";

export function toggleProofingVisibility(
  state: EditorState,
  kind: "spelling" | "grammar",
): EditorState {
  const key =
    kind === "spelling" ? "hideSpellingErrors" : "hideGrammaticalErrors";
  return {
    ...state,
    document: {
      ...state.document,
      settings: {
        ...state.document.settings,
        [key]: !state.document.settings?.[key],
      },
    },
  };
}
