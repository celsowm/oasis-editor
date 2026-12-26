import type {
  EditorDocument,
  EditorOpaqueRunData,
  EditorState,
} from "@/core/model.js";
import {
  getActiveZone,
  getDocumentParagraphs,
  findParagraphLocation,
} from "@/core/model.js";
import type { SmartArtSourceTextEdit } from "@/core/model/types/nativeSmartArt.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "./selectedObjectRun.js";
import {
  listSourceSmartArtTextNodes,
  planSourceSmartArtTextEdit,
  projectSourceSmartArtTextPlan,
  type SmartArtSourceTextNode,
  type SmartArtSourceTextPlan,
} from "@/ooxml/word/nativeSmartArtTextEdit.js";
import type { EditorDocxSourcePackage } from "@/core/model/types/docxSourcePackage.js";

function conflict(doc: EditorDocument): boolean {
  return Boolean(
    doc.opaqueDeletionIntents?.length ||
    doc.opaqueRelocationIntent ||
    doc.nativeChartDataIntent ||
    doc.nativeChartAnchorIntent ||
    doc.nativeChartResizeIntent ||
    doc.settings?.documentProtection?.enforcement,
  );
}
export function getSelectedSourceBackedSmartArt(
  state: EditorState,
): SelectedObjectRun | null {
  const doc = state.document;
  if (
    !doc.sourcePackage ||
    conflict(doc) ||
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    isDocumentTextLocked(state) ||
    fieldSelectionProtected(state)
  )
    return null;
  const selected = getSelectedObjectRun(
    state,
    (r) =>
      r.kind === "opaque" &&
      r.opaque.objectKind === "diagram" &&
      r.opaque.placement === "inline",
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
    return null;
  const intent = doc.nativeSmartArtTextIntent;
  if (
    intent &&
    (intent.runId !== selected.run.id ||
      intent.paragraphId !== selected.paragraph.id ||
      intent.signature !== selected.run.opaque.signature)
  )
    return null;
  return selected;
}
/** The source editor exposes only independently verified plain labels, not
 * structural controls from the authored SmartArt model. */
export function getSelectedImportedSmartArtTextNodes(
  state: EditorState,
): SmartArtSourceTextNode[] {
  const selected = getSelectedSourceBackedSmartArt(state);
  if (!selected || selected.run.kind !== "opaque") return [];
  const nodes = listSourceSmartArtTextNodes(
    state.document.sourcePackage,
    selected.run.opaque,
  );
  const intent = state.document.nativeSmartArtTextIntent;
  if (!intent) return nodes;
  const result = planSourceSmartArtTextEdit(
    state.document.sourcePackage,
    selected.run.opaque,
    intent.edits,
  );
  if (
    result.kind !== "planned" ||
    result.plan.original.ownerPath !== intent.ownerPath ||
    result.plan.original.ordinal !== intent.ordinal
  )
    return [];
  const changes = new Map(intent.edits.map((e) => [e.nodeId, e.text]));
  return nodes.map((n) => ({ ...n, text: changes.get(n.id) ?? n.text }));
}
export function setImportedSmartArtNodeText(
  state: EditorState,
  nodeId: string,
  text: string,
): EditorState {
  const selected = getSelectedSourceBackedSmartArt(state);
  if (!selected || selected.run.kind !== "opaque" || typeof text !== "string")
    return state;
  const doc = state.document;
  const nodes = listSourceSmartArtTextNodes(
    doc.sourcePackage,
    selected.run.opaque,
  );
  const target = nodes.find((n) => n.id === nodeId);
  if (!target) return state;
  const prior = doc.nativeSmartArtTextIntent;
  if (
    prior &&
    planSourceSmartArtTextEdit(
      doc.sourcePackage,
      selected.run.opaque,
      prior.edits,
    ).kind !== "planned"
  )
    return state;
  const effective =
    prior?.edits.find((e) => e.nodeId === nodeId)?.text ?? target.text;
  if (effective === text) return state;
  const edits: SmartArtSourceTextEdit[] = [...(prior?.edits ?? [])].filter(
    (e) => e.nodeId !== nodeId,
  );
  if (text !== target.text) edits.push({ nodeId, text });
  if (!edits.length) {
    if (!prior) return state;
    const { nativeSmartArtTextIntent: _removed, ...document } = doc;
    return { ...state, document };
  }
  const result = planSourceSmartArtTextEdit(
    doc.sourcePackage,
    selected.run.opaque,
    edits,
  );
  if (result.kind !== "planned") return state;
  if (
    prior &&
    (prior.ownerPath !== result.plan.original.ownerPath ||
      prior.ordinal !== result.plan.original.ordinal)
  )
    return state;
  return {
    ...state,
    document: {
      ...doc,
      nativeSmartArtTextIntent: {
        ...result.plan.original,
        paragraphId: selected.paragraph.id,
        runId: selected.run.id,
        edits,
      },
    },
  };
}

/** Revalidate the stored intent against the current actual occurrence and
 * freshly inspected original package, including at export after other edits. */
export function validateSourceSmartArtTextIntent(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): SmartArtSourceTextPlan | undefined {
  const intent = document.nativeSmartArtTextIntent;
  if (!intent) return undefined;
  if (conflict(document) || intent.ownerPath !== source.mainDocumentPart)
    throw Error("Invalid or conflicting SmartArt text intent");
  const matches = getDocumentParagraphs(document).flatMap((p) =>
    p.runs.flatMap((r) =>
      r.kind === "opaque" && r.opaque.signature === intent.signature
        ? [{ paragraph: p, run: r }]
        : [],
    ),
  );
  const selected = matches.length === 1 ? matches[0] : undefined;
  if (
    !selected ||
    selected.paragraph.id !== intent.paragraphId ||
    selected.run.id !== intent.runId ||
    selected.run.text !== "\uFFFC" ||
    selected.run.revision ||
    selected.run.revisionRangeMarker ||
    selected.run.sdtWrappers?.length ||
    selected.run.customXmlWrappers?.length ||
    findParagraphLocation(document, selected.paragraph.id)?.zone !== "main"
  )
    throw Error("SmartArt text target moved, copied or removed");
  const result = planSourceSmartArtTextEdit(
    source,
    selected.run.opaque,
    intent.edits,
  );
  if (
    result.kind !== "planned" ||
    result.plan.original.ownerPath !== intent.ownerPath ||
    result.plan.original.ordinal !== intent.ordinal ||
    result.plan.original.signature !== intent.signature
  )
    throw Error("Stale or unsupported SmartArt text intent");
  return result.plan;
}

/** Read-only preview bytes; original source package stays shared/immutable. */
export function resolveSmartArtTextPreviewSource(
  document: EditorDocument,
  paragraphId: string,
  run: EditorOpaqueRunData,
): EditorDocxSourcePackage | undefined {
  const source = document.sourcePackage,
    intent = document.nativeSmartArtTextIntent;
  if (
    !source ||
    !intent ||
    intent.signature !== run.signature ||
    intent.paragraphId !== paragraphId
  )
    return source;
  try {
    const plan = validateSourceSmartArtTextIntent(document, source);
    return plan ? projectSourceSmartArtTextPlan(source, plan) : source;
  } catch {
    return source;
  }
}
