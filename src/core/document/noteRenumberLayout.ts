/**
 * Page-aware footnote/endnote renumbering for `w:numRestart="eachPage"`.
 *
 * The pure model renumberer has no layout, so it treats `eachPage` as
 * continuous unless the caller supplies a paragraph-offset → page lookup.
 * This adapter projects the document once and supplies that lookup, keeping
 * layout imports out of `core/footnotes.ts` (which the layout layer imports).
 */
import type { EditorDocument } from "@/core/model.js";
import { getDocumentSections } from "@/core/model.js";
import { renumberFootnotes } from "@/core/footnotes.js";
import { renumberEndnotes } from "@/core/endnotes.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { createDocumentFieldContext } from "./fieldDocumentContext.js";

function hasEachPageRestart(document: EditorDocument): boolean {
  if (document.footnotes?.settings?.restart === "eachPage") return true;
  if (document.endnotes?.settings?.restart === "eachPage") return true;
  return getDocumentSections(document).some(
    (section) =>
      section.footnoteSettings?.restart === "eachPage" ||
      section.endnoteSettings?.restart === "eachPage",
  );
}

function pageAwareDocument(document: EditorDocument): EditorDocument {
  const layout = projectDocumentLayout(document);
  const context = createDocumentFieldContext(document, layout);
  const pageFor = (paragraphId: string, offset: number): number | undefined =>
    context.pageIndexAt(paragraphId, offset);
  let next = document;
  if (document.footnotes) next = renumberFootnotes(next, { pageFor });
  if (document.endnotes) next = renumberEndnotes(next, { pageFor });
  return next;
}

export function renumberFootnotesForDocument(
  document: EditorDocument,
): EditorDocument {
  return hasEachPageRestart(document)
    ? pageAwareDocument(document)
    : renumberFootnotes(document);
}

export function renumberEndnotesForDocument(
  document: EditorDocument,
): EditorDocument {
  return hasEachPageRestart(document)
    ? pageAwareDocument(document)
    : renumberEndnotes(document);
}
