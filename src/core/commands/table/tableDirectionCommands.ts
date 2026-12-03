import type { EditorState, EditorTableNode } from "@/core/model.js";
import {
  createTableRevisionMetadata,
  getActiveTableStory,
  patchStyleValue,
  readInnermostTableAtPath,
  resolveActiveTableLocation,
  updateActiveTableBlocks,
} from "./tableCommandUtils.js";
import type { EditorTableStyle } from "@/core/model.js";

function activeTable(state: EditorState): EditorTableNode | null {
  const target = resolveActiveTableLocation(state);
  if (!target) return null;
  const story = getActiveTableStory(state);
  if (!story) return null;
  return readInnermostTableAtPath(story, target.loc.tablePath);
}

/** True when the caret sits inside a table whose direction can be set. */
export function canSetActiveTableRtl(state: EditorState): boolean {
  return activeTable(state) !== null;
}

/** True when the active table lays its columns out right to left. */
export function isActiveTableRtl(state: EditorState): boolean {
  return activeTable(state)?.style?.bidiVisual === true;
}

/**
 * Word's Table Direction (`w:bidiVisual`): the first column stands at the right
 * edge and columns run right to left. `value` omitted toggles. A no-op outside
 * a table or when the table already has the requested direction.
 */
export function setActiveTableRtl(
  state: EditorState,
  value?: boolean,
): EditorState {
  const table = activeTable(state);
  if (!table) return state;
  const next = value ?? !(table.style?.bidiVisual === true);
  if ((table.style?.bidiVisual === true) === next) return state;

  return updateActiveTableBlocks(state, (current): EditorTableNode => {
    let style = current.style;
    if (state.trackChangesEnabled && !style?.revision) {
      style = {
        ...(style ?? {}),
        revision: {
          ...createTableRevisionMetadata(),
          type: "property",
          previous: { ...(style ?? {}) },
        },
      };
    }
    // `false` is stored as absent so the exported table stays minimal.
    const patched = patchStyleValue(style, "bidiVisual", next ? true : null);
    return { ...current, style: patched as EditorTableStyle | undefined };
  });
}
