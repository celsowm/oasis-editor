import type {
  EditorState,
  EditorTextRun,
  EditorNativeSmartArtData,
  EditorDocxOpaqueObject,
} from "@/core/model.js";
import { getActiveZone, getParagraphs } from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import { normalizeSelection } from "@/core/selection.js";
import { resolveConvertibleSmartArt } from "@/ooxml/word/nativeSmartArtSource.js";

function conversionTarget(state: EditorState):
  | {
      selected: SelectedObjectRun;
      source: {
        diagram: EditorNativeSmartArtData;
        object: EditorDocxOpaqueObject;
      };
    }
  | undefined {
  const doc = state.document;
  if (
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    isDocumentTextLocked(state) ||
    fieldSelectionProtected(state) ||
    doc.settings?.documentProtection?.enforcement ||
    doc.opaqueRelocationIntent ||
    doc.nativeSmartArtTextIntent ||
    doc.nativeChartDataIntent ||
    doc.nativeChartResizeIntent ||
    doc.nativeChartAnchorIntent
  )
    return undefined;
  const selected = getSelectedObjectRun(
    state,
    (run) => run.kind === "opaque" && run.opaque.objectKind === "diagram",
  );
  if (
    !selected ||
    selected.run.kind !== "opaque" ||
    selected.run.text !== "\uFFFC" ||
    selected.run.revision ||
    selected.run.revisionRangeMarker ||
    selected.run.sdtWrappers?.length ||
    selected.run.customXmlWrappers?.length
  )
    return undefined;
  const source = resolveConvertibleSmartArt(
    doc.sourcePackage,
    selected.run.opaque,
  );
  if (
    !source ||
    doc.opaqueDeletionIntents?.some(
      (intent) =>
        intent.ownerPath === source.object.ownerPath &&
        intent.ordinal === source.object.ordinal,
    )
  )
    return undefined;
  return { selected, source };
}

export function canConvertSelectedImportedSmartArt(
  state: EditorState,
): boolean {
  return conversionTarget(state) !== undefined;
}

/** Opt-in conversion of an exactly recognized Oasis-authored source diagram.
 * The source-removal proof and new typed run are committed atomically. On
 * export the existing opaque audit must verify the authorized removal and
 * the exact generated replacement before dependency pruning. */
export function convertSelectedImportedSmartArt(
  state: EditorState,
): EditorState {
  const target = conversionTarget(state);
  if (!target) return state;
  const { selected, source } = target;
  const nextParagraphs = getParagraphs(state).map((paragraph, index) => {
    const cloned = cloneParagraph(paragraph);
    if (index !== selected.paragraphIndex) return cloned;
    return {
      ...cloned,
      runs: paragraph.runs.map((run): EditorTextRun =>
        run.id === selected.run.id && run.kind === "opaque"
          ? {
              id: run.id,
              text: run.text,
              styles: run.styles,
              kind: "nativeSmartArt",
              nativeSmartArt: source.diagram,
            }
          : cloneRun(run),
      ),
    };
  });
  const next = cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
  return {
    ...next,
    document: {
      ...next.document,
      opaqueDeletionIntents: [
        ...(state.document.opaqueDeletionIntents ?? []),
        {
          ownerPath: source.object.ownerPath,
          ordinal: source.object.ordinal,
          signature: source.object.signature,
        },
      ],
    },
  };
}
