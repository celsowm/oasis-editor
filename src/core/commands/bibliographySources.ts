/**
 * Commands for managing the document's bibliography sources (Word's
 * `b:Sources` source store). Sources are the citation source manager's data
 * layer: they can be referenced by `CITATION` fields and emitted by a
 * `BIBLIOGRAPHY` field, and round-trip through canonical and source-backed
 * DOCX export.
 */
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import type {
  EditorBibliographySource,
  EditorBibliographySources,
  EditorState,
} from "@/core/model.js";

function nextSourceId(sources: EditorBibliographySources): string {
  let next = 1;
  const taken = new Set(Object.keys(sources.items).concat(sources.order));
  while (taken.has(`source${next}`)) next += 1;
  return `source${next}`;
}

function cloneSources(
  sources: EditorBibliographySources,
): EditorBibliographySources {
  return {
    items: { ...sources.items },
    order: [...sources.order],
    ...(sources.style !== undefined ? { style: sources.style } : {}),
  };
}

/** Add a source, or edit the one with the same `id`/`docxTagHint`. */
export function addBibliographySource(
  state: EditorState,
  source: EditorBibliographySource,
): EditorState {
  const sources = cloneSources(
    state.document.bibliographySources ?? {
      items: {},
      order: [],
    },
  );
  const entry: EditorBibliographySource = {
    ...source,
    id: source.id ?? nextSourceId(sources),
  };
  const existing = sources.order.find(
    (id) =>
      sources.items[id]!.docxTagHint === entry.docxTagHint ||
      sources.items[id]!.docxTagHint === entry.id,
  );
  const proposedDocument = {
    ...state.document,
    bibliographySources: {
      ...sources,
      items: existing
        ? { ...sources.items, [existing]: entry }
        : { ...sources.items, [entry.id]: entry },
      order: existing ? sources.order : [...sources.order, entry.id],
    },
  };
  return applyCoreContentControlEdit(state, {
    ...state,
    document: proposedDocument,
  });
}

/** Remove a source by its editor-local id. */
export function removeBibliographySource(
  state: EditorState,
  id: string,
): EditorState {
  const sources = state.document.bibliographySources;
  if (!sources || !sources.items[id]) return state;
  const next = cloneSources(sources);
  delete next.items[id];
  next.order = next.order.filter((key) => key !== id);
  return applyCoreContentControlEdit(state, {
    ...state,
    document: {
      ...state.document,
      bibliographySources: next,
    },
  });
}

/** Replace the style recorded on `b:Sources/@StyleName`. */
export function setBibliographyStyle(
  state: EditorState,
  style: string | null,
): EditorState {
  const sources = state.document.bibliographySources;
  if (!sources) return state;
  const next = cloneSources(sources);
  if (style) next.style = style;
  else delete next.style;
  return applyCoreContentControlEdit(state, {
    ...state,
    document: {
      ...state.document,
      bibliographySources: next,
    },
  });
}
