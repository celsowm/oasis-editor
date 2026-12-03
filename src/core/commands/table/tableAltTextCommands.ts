import type {
  EditorState,
  EditorTableNode,
  EditorTableStyle,
} from "@/core/model.js";
import {
  createTableRevisionMetadata,
  resolveActiveTableLocation,
  updateActiveTableBlocks,
} from "./tableCommandUtils.js";

/** `null` clears a field, `undefined` leaves it unchanged. */
export interface TableAltTextPayload {
  title?: string | null;
  description?: string | null;
}

export function canSetActiveTableAltText(state: EditorState): boolean {
  return resolveActiveTableLocation(state) !== null;
}

/**
 * Accessibility alt text for the active table (`w:tblCaption` title and
 * `w:tblDescription`). Empty strings clear the field. A no-op outside a table
 * or when nothing would change.
 */
export function setActiveTableAltText(
  state: EditorState,
  payload: TableAltTextPayload,
): EditorState {
  if (!resolveActiveTableLocation(state)) return state;
  let changed = false;
  const next = updateActiveTableBlocks(state, (table): EditorTableNode => {
    const style: EditorTableStyle = { ...(table.style ?? {}) };
    const apply = (
      key: "altTitle" | "altDescription",
      value: string | null | undefined,
    ): void => {
      if (value === undefined) return;
      const normalized = value === null || value.trim() === "" ? null : value;
      if ((style[key] ?? null) === normalized) return;
      changed = true;
      if (normalized === null) delete style[key];
      else style[key] = normalized;
    };
    apply("altTitle", payload.title);
    apply("altDescription", payload.description);
    if (!changed) return table;
    if (state.trackChangesEnabled && !table.style?.revision) {
      style.revision = {
        ...createTableRevisionMetadata(),
        type: "property",
        previous: { ...(table.style ?? {}) },
      };
    }
    return {
      ...table,
      style: Object.keys(style).length > 0 ? style : undefined,
    };
  });
  return changed ? next : state;
}
