import type { EditorState } from "@/core/model.js";
import {
  getDocumentSections,
  getParagraphLength,
  paragraphOffsetToPosition,
} from "@/core/model.js";

/**
 * Resolves an internal `#bookmark` hyperlink to a navigation-only state update.
 * The bookmark must match exactly one main-story paragraph target and carry a
 * valid start offset; no document data or history entry is changed.
 */
export function resolveBookmarkLinkNavigation(
  state: EditorState,
  href: string,
): EditorState | undefined {
  if (!href.startsWith("#") || href.length < 2) return undefined;
  const name = href.slice(1);
  const registry = state.document.bookmarks;
  if (!registry) return undefined;
  const matches = Object.values(registry.items).filter(
    (bookmark) => bookmark.name.toLowerCase() === name.toLowerCase(),
  );
  if (matches.length !== 1) return undefined;
  const bookmark = matches[0]!;
  if (
    !bookmark.start ||
    !registry.order.includes(bookmark.id) ||
    !Number.isInteger(bookmark.start.offset) ||
    bookmark.start.offset < 0
  ) {
    return undefined;
  }
  const sections = getDocumentSections(state.document);
  const targets = sections.flatMap((section, sectionIndex) =>
    section.blocks
      .filter(
        (block): block is Extract<typeof block, { type: "paragraph" }> =>
          block.type === "paragraph" &&
          block.id === bookmark.start!.paragraphId,
      )
      .map((paragraph) => ({ paragraph, sectionIndex })),
  );
  if (targets.length !== 1) return undefined;
  const { paragraph, sectionIndex } = targets[0]!;
  if (bookmark.start.offset > getParagraphLength(paragraph)) return undefined;
  const position = paragraphOffsetToPosition(paragraph, bookmark.start.offset);
  return {
    ...state,
    activeZone: "main",
    activeFootnoteId: undefined,
    activeSectionIndex: sectionIndex,
    selection: { anchor: position, focus: position },
  };
}
