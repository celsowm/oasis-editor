import type { EditorParagraphListStyle } from "@/core/model/types/primitives.js";

export interface EditorListOoxmlNumberingMetadata {
  /** Original `w:num/@w:numId` for an imported list instance. */
  sourceNumId?: number;
  /** Original `w:abstractNum/@w:abstractNumId` referenced by that instance. */
  sourceAbstractNumId?: number;
  /** Original ST_NumberFormat token, including formats Oasis cannot render. */
  format?: string;
  /** Modelled format/kind at import time, used to detect an explicit edit. */
  importedFormat?: EditorParagraphListStyle["format"];
  importedKind: EditorParagraphListStyle["kind"];
  /** `w:startAt` at import time, used to detect an explicit edit. */
  importedStartAt?: number;
  /** `w:lvlRestart/@w:val`. Zero means never restart. */
  restartAfterLevel?: number;
  /** Effective `w:start` per level of the referenced abstract definition. */
  abstractLevelStarts?: number[];
  /** Start value used when a higher level restarts each level of this num. */
  levelRestartStarts?: number[];
  /** Effective explicit `w:startOverride` per level of this num (0..8). */
  levelStartOverrides?: Array<number | undefined>;
  /** Per-level `w:lvlRestart` for this num's effective levels. */
  levelRestartAfter?: Array<number | undefined>;
  /**
   * Shared counter identity for imported lists. Different `w:num` instances
   * that reference the same abstract definition share counters in Word unless
   * a level carries an explicit start override.
   */
  counterKey?: string;
  /** Restart this list instance at a section boundary. */
  restartAfterBreak?: boolean;
  /** `w:pStyle/@w:val` associated with this numbering level. */
  paragraphStyleId?: string;
  /** `w:abstractNum/w:numStyleLink/@w:val`. */
  numStyleLink?: string;
  /** `w:abstractNum/w:styleLink/@w:val`. */
  styleLink?: string;
  /** `w:abstractNum/w:multiLevelType/@w:val`. */
  multiLevelType?: "singleLevel" | "multilevel" | "hybridMultilevel";
  /** `w:abstractNum/w:nsid/@w:val`. */
  nsid?: string;
  /** `w:abstractNum/w:tmpl/@w:val`. */
  tmpl?: string;
}

type EditorListWithOoxmlMetadata = EditorParagraphListStyle & {
  ooxmlNumbering?: EditorListOoxmlNumberingMetadata;
};

export function setEditorListOoxmlNumberingMetadata(
  list: EditorParagraphListStyle,
  metadata: Omit<
    EditorListOoxmlNumberingMetadata,
    "importedFormat" | "importedKind" | "importedStartAt"
  >,
): void {
  (list as EditorListWithOoxmlMetadata).ooxmlNumbering = {
    ...metadata,
    importedFormat: list.format,
    importedKind: list.kind,
    importedStartAt: list.startAt,
  };
}

export function getEditorListOoxmlNumberingMetadata(
  list: EditorParagraphListStyle,
): EditorListOoxmlNumberingMetadata | undefined {
  return (list as EditorListWithOoxmlMetadata).ooxmlNumbering;
}

/**
 * Uses the source format only while the editor-visible kind/format still match
 * their imported state. An explicit list-format edit therefore wins.
 */
export function getEffectiveEditorListOoxmlFormat(
  list: EditorParagraphListStyle,
): string | undefined {
  const metadata = getEditorListOoxmlNumberingMetadata(list);
  if (
    !metadata?.format ||
    metadata.importedKind !== list.kind ||
    metadata.importedFormat !== list.format
  ) {
    return undefined;
  }
  return metadata.format;
}
