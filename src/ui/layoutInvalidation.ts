import type { EditorState, EditorParagraphNode } from "@/core/model.js";
import {
  getDocumentSectionsCanonical,
  getParagraphs,
  getRunImage,
  getRunSignatureLine,
} from "@/core/model.js";
import type { LayoutInvalidation } from "@/app/controllers/useEditorLayout.js";

/**
 * Cheap diff between two editor states. Produces an explicit
 * `LayoutInvalidation` hint for the layout controller, so the layout effect
 * never has to walk every paragraph in the document on every keystroke.
 */
export function computeLayoutInvalidationFromTransaction(
  prev: EditorState,
  next: EditorState,
): LayoutInvalidation {
  if (prev === next || prev.document === next.document) {
    return {};
  }

  // Fast structural check in canonical order: section-by-section including
  // header/body/footer block ids.
  const serializeSections = (state: EditorState): string =>
    getDocumentSectionsCanonical(state.document)
      .map((section): string =>
        [
          ...(section.header ?? []).map((block): string => block.id),
          ...section.blocks.map((block): string => block.id),
          ...(section.footer ?? []).map((block): string => block.id),
        ].join("|"),
      )
      .join("||");

  const structureChanged = serializeSections(prev) !== serializeSections(next);

  if (structureChanged) {
    return { dirtyAll: true, structureChanged: true };
  }

  // Same block shape: compare paragraphs by id, find ones whose run text
  // or shape changed. This is the typing/backspace fast path.
  const prevParas = getParagraphs(prev);
  const nextParas = getParagraphs(next);
  const prevById = new Map<string, EditorParagraphNode>();
  for (const p of prevParas) prevById.set(p.id, p);

  const dirtyParagraphIds: string[] = [];
  // Imported SmartArt text edits live in an immutable document intent, not
  // the paragraph run. Invalidate the old/new occurrence even on undo or
  // clearing a draft, so the cached canvas paint reflects the actual text.
  const beforeText = prev.document.nativeSmartArtTextIntent,
    afterText = next.document.nativeSmartArtTextIntent;
  if (JSON.stringify(beforeText) !== JSON.stringify(afterText)) {
    if (beforeText) dirtyParagraphIds.push(beforeText.paragraphId);
    if (afterText) dirtyParagraphIds.push(afterText.paragraphId);
  }
  for (const np of nextParas) {
    const pp = prevById.get(np.id);
    if (!pp) {
      dirtyParagraphIds.push(np.id);
      continue;
    }
    if (pp === np) {
      // Reference equality: nothing changed.
      continue;
    }
    if (pp.runs.length !== np.runs.length) {
      dirtyParagraphIds.push(np.id);
      continue;
    }
    let changed = false;
    for (let i = 0; i < pp.runs.length; i += 1) {
      const a = pp.runs[i]!;
      const b = np.runs[i]!;
      if (a === b) continue;
      if (a.id !== b.id || a.text !== b.text) {
        changed = true;
        break;
      }
      if (a.kind === "nativeSmartArt" || b.kind === "nativeSmartArt") {
        if (a.kind !== "nativeSmartArt" || b.kind !== "nativeSmartArt") {
          changed = true;
          break;
        }
        const ad = a.nativeSmartArt,
          bd = b.nativeSmartArt;
        if (
          ad.width !== bd.width ||
          ad.height !== bd.height ||
          ad.model.layout !== bd.model.layout ||
          ad.model.palette !== bd.model.palette ||
          JSON.stringify(ad.model.roots) !== JSON.stringify(bd.model.roots) ||
          JSON.stringify(Array.from(ad.model.nodes)) !==
            JSON.stringify(Array.from(bd.model.nodes))
        ) {
          changed = true;
          break;
        }
      }
      const aImage = getRunImage(a);
      const bImage = getRunImage(b);
      if (
        Boolean(aImage) !== Boolean(bImage) ||
        (aImage?.width ?? -1) !== (bImage?.width ?? -1) ||
        (aImage?.height ?? -1) !== (bImage?.height ?? -1) ||
        (aImage?.floating?.wrap ?? "") !== (bImage?.floating?.wrap ?? "") ||
        Boolean(aImage?.floating?.behindDoc) !==
          Boolean(bImage?.floating?.behindDoc) ||
        (aImage?.wrapPolygon?.length ?? -1) !==
          (bImage?.wrapPolygon?.length ?? -1)
      ) {
        changed = true;
        break;
      }
      const aSignatureLine = getRunSignatureLine(a);
      const bSignatureLine = getRunSignatureLine(b);
      if (
        Boolean(aSignatureLine) !== Boolean(bSignatureLine) ||
        (aSignatureLine?.width ?? -1) !== (bSignatureLine?.width ?? -1) ||
        (aSignatureLine?.height ?? -1) !== (bSignatureLine?.height ?? -1) ||
        (aSignatureLine?.floating?.wrap ?? "") !==
          (bSignatureLine?.floating?.wrap ?? "") ||
        Boolean(aSignatureLine?.floating?.behindDoc) !==
          Boolean(bSignatureLine?.floating?.behindDoc)
      ) {
        changed = true;
        break;
      }
    }
    if (changed) {
      dirtyParagraphIds.push(np.id);
    }
  }

  return { dirtyParagraphIds: [...new Set(dirtyParagraphIds)] };
}
