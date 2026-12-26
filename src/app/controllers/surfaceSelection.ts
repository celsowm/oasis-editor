import {
  type EditorEditingZone,
  type EditorState,
  type EditorPosition,
  type EditorParagraphNode,
  type EditorBlockNode,
  findParagraphLocation,
  getDocumentSections,
  type HeaderFooterStoryKind,
  getSectionHeaderFooterBlocks,
  getDocumentParagraphs,
  getActiveSectionIndex,
  getParagraphText,
  paragraphOffsetToPosition,
  getBlockParagraphs,
  normalizePageSettings,
  DEFAULT_EDITOR_PAGE_SETTINGS,
} from "@/core/model.js";
import { createSectionBoundaryParagraph } from "@/core/editorState.js";
import { resolveWordSelection } from "@/core/wordBoundaries.js";
import { setSelection } from "@/core/commands/selection.js";
import type { SurfaceHit } from "@/ui/canvas/CanvasHitTestService.js";
/**
 * Resolves the first navigable paragraph in a header/footer zone, creating a
 * boundary paragraph (and the containing block array) when the zone is empty.
 */
function resolveZoneFirstParagraph(
  blocks: EditorBlockNode[] | undefined,
  zone: "header" | "footer",
): {
  paragraph: EditorParagraphNode | null;
  blocks: EditorBlockNode[] | undefined;
} {
  if (!blocks || blocks.length === 0) {
    const paragraph = createSectionBoundaryParagraph(zone);
    return { paragraph, blocks: [paragraph] };
  }
  const firstBlock = blocks[0]!;
  const paragraph =
    firstBlock.type === "paragraph"
      ? firstBlock
      : (getBlockParagraphs(firstBlock)[0] ?? null);
  return { paragraph, blocks };
}

/**
 * Resolves which header/footer story owns a paragraph. First/even variants
 * are distinct objects from the default story, so selecting one must switch
 * the active story kind; otherwise the editable stream remaps the selection
 * onto the default story's first paragraph.
 */
function storyKindForParagraph(
  state: EditorState,
  zone: EditorEditingZone,
  paragraphId: string,
): HeaderFooterStoryKind | undefined {
  if (zone !== "header" && zone !== "footer") return undefined;
  const sections = getDocumentSections(state.document);
  const section =
    sections[
      Math.max(0, Math.min(getActiveSectionIndex(state), sections.length - 1))
    ];
  if (!section) return undefined;
  for (const kind of ["firstPage", "evenPage", "default"] as const) {
    const blocks = getSectionHeaderFooterBlocks(section, zone, kind);
    if (!blocks) continue;
    const found = blocks.some((block) =>
      getBlockParagraphs(block).some(
        (paragraph) => paragraph.id === paragraphId,
      ),
    );
    if (found) return kind;
  }
  return undefined;
}

export function resolveSurfaceSelection(
  state: EditorState,
  targetZone: EditorEditingZone,
  newState: EditorState,
  targetPosition?: EditorPosition,
): EditorState {
  const isZoneTransition = targetZone !== (state.activeZone ?? "main");
  const targetFootnoteId =
    targetZone === "footnote" && targetPosition
      ? findParagraphLocation(newState.document, targetPosition.paragraphId)
          ?.footnoteId
      : undefined;
  const isFootnoteTransition =
    targetZone === "footnote" && targetFootnoteId !== state.activeFootnoteId;
  if (!isZoneTransition && !isFootnoteTransition) {
    const storyKind = targetPosition
      ? storyKindForParagraph(state, targetZone, targetPosition.paragraphId)
      : undefined;
    if (
      storyKind &&
      storyKind !== (state.activeHeaderFooterStory ?? "default")
    ) {
      return { ...newState, activeHeaderFooterStory: storyKind };
    }
    return newState;
  }

  let updatedDocument = newState.document;
  let activeSectionIndex = state.activeSectionIndex ?? 0;

  if (!updatedDocument.sections || updatedDocument.sections.length === 0) {
    const headerParagraph = createSectionBoundaryParagraph("header");
    const footerParagraph = createSectionBoundaryParagraph("footer");
    updatedDocument = {
      ...updatedDocument,
      sections: [
        {
          id: "section:1",
          blocks: [],
          pageSettings: normalizePageSettings(
            updatedDocument.pageSettings ?? DEFAULT_EDITOR_PAGE_SETTINGS,
          ),
          header: [headerParagraph],
          footer: [footerParagraph],
        },
      ],
    };
    activeSectionIndex = 0;
  }

  const sections = updatedDocument.sections!;
  const section = sections[activeSectionIndex]!;
  let zoneParagraph: EditorParagraphNode | null = null;
  if (targetZone === "header" || targetZone === "footer") {
    const resolved = resolveZoneFirstParagraph(section[targetZone], targetZone);
    zoneParagraph = resolved.paragraph;
    if (resolved.blocks !== section[targetZone]) {
      const updated = [...sections];
      updated[activeSectionIndex] = {
        ...section,
        [targetZone]: resolved.blocks,
      };
      updatedDocument = { ...updatedDocument, sections: updated };
    }
  }

  const zonePosition = targetPosition
    ? targetPosition
    : zoneParagraph
      ? paragraphOffsetToPosition(zoneParagraph, 0)
      : newState.selection.anchor;

  const transitionStoryKind = targetPosition
    ? storyKindForParagraph(
        { ...state, document: updatedDocument },
        targetZone,
        targetPosition.paragraphId,
      )
    : undefined;
  return {
    ...newState,
    document: updatedDocument,
    selection: { anchor: zonePosition, focus: zonePosition },
    activeSectionIndex,
    activeZone: targetZone,
    ...(transitionStoryKind
      ? { activeHeaderFooterStory: transitionStoryKind }
      : {}),
    activeFootnoteId: targetZone === "footnote" ? targetFootnoteId : undefined,
  };
}

export function resolveTripleClickParagraphRange(
  state: EditorState,
  paragraph: EditorParagraphNode,
  targetZone: EditorEditingZone,
): { start: EditorPosition; end: EditorPosition } {
  const zoneParagraphs = getDocumentParagraphs(state.document).filter(
    (candidate): boolean => {
      const location = findParagraphLocation(state.document, candidate.id);
      return location !== null && location.zone === targetZone;
    },
  );
  const index = zoneParagraphs.findIndex(
    (candidate): boolean => candidate.id === paragraph.id,
  );
  const nextParagraph = index >= 0 ? zoneParagraphs[index + 1] : undefined;
  const start = paragraphOffsetToPosition(paragraph, 0);
  const end = nextParagraph
    ? paragraphOffsetToPosition(nextParagraph, 0)
    : paragraphOffsetToPosition(paragraph, getParagraphText(paragraph).length);
  return { start, end };
}

export function selectSurfaceWord(
  state: EditorState,
  hit: SurfaceHit,
  paragraph: EditorParagraphNode,
): EditorState {
  const word = resolveWordSelection(
    getParagraphText(paragraph),
    hit.paragraphOffset,
  );
  const start = paragraphOffsetToPosition(paragraph, word.start);
  const end = paragraphOffsetToPosition(paragraph, word.end);
  return resolveSurfaceSelection(
    state,
    hit.zone,
    setSelection(state, { anchor: start, focus: end }),
    start,
  );
}
