import type { EditorImageFloatingLayout, EditorState } from "@/core/model.js";
import {
  getSelectedFloatingObjectRun,
  patchSelectedFloatingRunLayout,
} from "./floatingObjectRun.js";

/** Word's Layering moves, matching WordCraft's `arrange.bringForward`. */
export type ZOrderMove = "front" | "back";

/**
 * True when a floating-capable object (image, text box or authored chart) is
 * selected. Layering only applies to floating objects (an inline object
 * already sits in the text layer), but Word activates the controls for any
 * selected picture/text box/chart.
 */
export function canReorderSelectedFloatingObject(state: EditorState): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/**
 * Word's "Bring Forward"/"Send Backward" (WordCraft `arrange.bringForward` /
 * `arrange.sendBackward`): moves the selected object to the front of, or
 * behind, the text layer by toggling the floating `behindDoc` flag. An inline
 * object is floated ("front") as part of the move. A no-op when no object is
 * selected.
 */
export function reorderSelectedFloatingObject(
  state: EditorState,
  move: ZOrderMove,
): EditorState {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return state;
  return patchSelectedFloatingRunLayout(state, (floating) => {
    const base: EditorImageFloatingLayout = {
      ...(floating ?? {
        type: "floating",
        allowOverlap: true,
        positionH: { relativeFrom: "column", offset: 0 },
        positionV: { relativeFrom: "paragraph", offset: 0 },
      }),
      type: "floating",
      wrap: "none",
      behindDoc: move === "back",
    };
    return base;
  });
}
