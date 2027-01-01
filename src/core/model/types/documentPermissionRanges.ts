/**
 * Editable permission-range registry (Word's `w:permStart` / `w:permEnd`).
 *
 * Permission ranges are document-level *ranges* independent of the run tree,
 * like bookmarks and comment ranges. Each range owns two logical anchors
 * expressed as a paragraph id plus a character offset into that paragraph's
 * flattened text. When document protection is enforced in `readOnly` or
 * `comments` mode, ranges matching the current author remain editable while
 * everything outside them stays protected.
 */
export interface EditorPermissionRangeAnchor {
  /** Id of the paragraph this anchor lives in (`EditorParagraphNode.id`). */
  paragraphId: string;
  /** Character offset into the paragraph's flattened text stream. */
  offset: number;
  /** Document-order sequence for deterministic export of shared offsets. */
  seq?: number;
}

export interface EditorPermissionRange {
  /** Stable editor-local id (not the DOCX `w:id`). */
  id: string;
  /** Original DOCX `w:id`, used as a hint for export id stability. */
  docxIdHint?: number;
  /** `w:edGrp`: editing group allowed inside the range (e.g. `everyone`). */
  editorGroup?: string;
  /** `w:ed`: named editor allowed inside the range. */
  editor?: string;
  /** Table column range start (`w:permStart/@w:colFirst`). */
  colFirst?: number;
  /** Table column range end (`w:permStart/@w:colLast`). */
  colLast?: number;
  /** Start anchor. Absent for malformed orphan ends. */
  start?: EditorPermissionRangeAnchor;
  /**
   * End anchor. Absent when the source range is left open; such a range runs
   * to the end of its story for enforcement and keeps its open form on export.
   */
  end?: EditorPermissionRangeAnchor;
}

export interface EditorPermissionRanges {
  items: Record<string, EditorPermissionRange>;
  /** Stable creation/import order for deterministic export. */
  order: string[];
}
