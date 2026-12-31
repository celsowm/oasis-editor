/**
 * Endnote layout: unlike footnotes (which reserve space at the bottom of every
 * page), endnotes are collected at the very end of the document. Rather than
 * duplicating the iterative footnote reservation machinery, we derive a
 * document whose last section has the referenced endnote bodies appended to
 * its block flow. Normal pagination then handles overflow onto new pages, and
 * block rendering / hit-testing are reused as-is.
 *
 * This transform is applied only for layout — the persisted model keeps the
 * endnote bodies in `document.endnotes`, and export reads them from there.
 */
import type {
  EditorBlockNode,
  EditorDocument,
  EditorParagraphNode,
  EditorSection,
} from "@/core/model.js";
import { getFootnoteDisplayMarker } from "@/core/footnotes.js";
import {
  findEndnoteReference,
  listReferencedEndnotes,
} from "@/core/endnotes.js";

const FLOW_ID_PREFIX = "endnote-flow";

function makeMarkerRun(
  endnoteId: string,
  marker: string,
): EditorParagraphNode["runs"][number] {
  return {
    id: `${FLOW_ID_PREFIX}:marker:${endnoteId}`,
    text: `${marker}. `,
    styles: { superscript: true },
    kind: "text",
  };
}

function prependMarker(
  paragraph: EditorParagraphNode,
  endnoteId: string,
  marker: string,
): EditorParagraphNode {
  return {
    ...paragraph,
    id: `${FLOW_ID_PREFIX}:p:${endnoteId}:${paragraph.id}`,
    runs: [makeMarkerRun(endnoteId, marker), ...paragraph.runs],
  };
}

function emptyMarkerParagraph(
  endnoteId: string,
  marker: string,
): EditorParagraphNode {
  return {
    id: `${FLOW_ID_PREFIX}:p:${endnoteId}:empty`,
    type: "paragraph",
    runs: [
      makeMarkerRun(endnoteId, marker),
      { id: `${FLOW_ID_PREFIX}:text:${endnoteId}`, text: "", kind: "text" },
    ],
  };
}

function spacerParagraph(scope = ""): EditorParagraphNode {
  return {
    id: `${FLOW_ID_PREFIX}:spacer${scope}`,
    type: "paragraph",
    runs: [
      { id: `${FLOW_ID_PREFIX}:spacer${scope}:text`, text: "", kind: "text" },
    ],
  };
}

/**
 * Build the block list that renders every referenced endnote body, each tagged
 * with its display marker, in reading order.
 */
function buildEndnoteFlowBlocks(
  document: EditorDocument,
  include?: ReadonlySet<string>,
  scope = "",
): EditorBlockNode[] {
  const referenced = listReferencedEndnotes(document).filter(
    (ref) => !include || include.has(ref.endnoteId),
  );
  const items = document.endnotes?.items;
  if (!items || referenced.length === 0) {
    return [];
  }
  const format = document.endnotes?.settings?.numberFormat ?? "decimal";

  const out: EditorBlockNode[] = [spacerParagraph(scope)];
  for (const ref of referenced) {
    const endnote = items[ref.endnoteId];
    if (!endnote) continue;
    const referenceText = findEndnoteReference(document, ref.endnoteId)?.run
      .text;
    const marker =
      ref.customMark ??
      (referenceText && referenceText !== "?"
        ? referenceText
        : getFootnoteDisplayMarker(ref.index, format));
    const blocks = endnote.blocks;
    if (blocks.length === 0) {
      out.push(emptyMarkerParagraph(ref.endnoteId, marker));
      continue;
    }
    blocks.forEach((block, index): void => {
      if (index === 0 && block.type === "paragraph") {
        out.push(prependMarker(block, ref.endnoteId, marker));
        return;
      }
      if (index === 0) {
        // First block is a table: emit a marker paragraph before it.
        out.push(emptyMarkerParagraph(ref.endnoteId, marker));
      }
      out.push(block);
    });
  }
  return out;
}

/**
 * Return a document whose last section has the endnote flow appended. When the
 * document has no referenced endnotes the original document is returned
 * unchanged (referential equality preserved).
 */
export function injectEndnotesIntoDocument(
  document: EditorDocument,
): EditorDocument {
  const flowBlocks = buildEndnoteFlowBlocks(document);
  if (flowBlocks.length === 0) {
    return document;
  }
  const sections = document.sections;
  if (!sections || sections.length === 0) {
    return document;
  }
  const lastIndex = sections.length - 1;
  // Endnotes referenced in a `sectEnd` section stay with that section; the
  // rest (including every note when no section opts in) go to the last one.
  const effectivePosition = (section: EditorSection): "sectEnd" | "docEnd" => {
    const pos =
      section.endnoteSettings?.position ??
      section.endnotePosition ??
      document.endnotes?.settings?.position ??
      "docEnd";
    return pos === "sectEnd" ? "sectEnd" : "docEnd";
  };
  const sectionEndIds = sections.map((section): Set<string> =>
    !section.noEndnote && effectivePosition(section) === "sectEnd"
      ? new Set(
          listReferencedEndnotes({ ...document, sections: [section] }).map(
            (ref) => ref.endnoteId,
          ),
        )
      : new Set<string>(),
  );
  const claimed = new Set(sectionEndIds.flatMap((ids) => [...ids]));
  const visibleIds = new Set(
    listReferencedEndnotes({
      ...document,
      sections: sections.filter((section) => !section.noEndnote),
    }).map((ref) => ref.endnoteId),
  );
  const remaining = new Set(
    listReferencedEndnotes(document)
      .map((ref) => ref.endnoteId)
      .filter((id) => visibleIds.has(id) && !claimed.has(id)),
  );
  const nextSections: EditorSection[] = sections.map(
    (section, index): EditorSection => {
      const own = section.noEndnote ? new Set<string>() : sectionEndIds[index]!;
      const ids = new Set([...own, ...(index === lastIndex ? remaining : [])]);
      if (ids.size === 0) return section;
      const flow = buildEndnoteFlowBlocks(document, ids, `:s${index}`);
      return flow.length === 0
        ? section
        : { ...section, blocks: [...section.blocks, ...flow] };
    },
  );
  return { ...document, sections: nextSections };
}
