import type {
  EditorDocument,
  EditorLayoutBlock,
  EditorLayoutDocument,
  EditorLayoutPage,
} from "@/core/model.js";
import { getDocumentSections } from "@/core/model.js";
import { getEffectiveParagraphStyle } from "./paragraphPagination.js";

/** Automatic gap between a line number and its text (Word: about 0.2 inch). */
export const DEFAULT_LINE_NUMBER_DISTANCE_PX = 20;

function numberBlock(
  block: EditorLayoutBlock,
  document: EditorDocument,
  countBy: number,
  distance: number,
  counter: { value: number },
): EditorLayoutBlock {
  if (
    block.blockType !== "paragraph" ||
    block.sourceBlock.type !== "paragraph" ||
    !block.layout
  ) {
    return block;
  }
  const style = getEffectiveParagraphStyle(block.sourceBlock, document.styles);
  if (style.suppressLineNumbers) return block;
  // Projected paragraph layouts are cached and shared: never mutate their lines.
  const lines = block.layout.lines.map((line) => {
    counter.value += 1;
    return counter.value % countBy === 0
      ? { ...line, lineNumber: { value: counter.value, distance } }
      : line;
  });
  return { ...block, layout: { ...block.layout, lines } };
}

/**
 * Assigns `w:lnNumType` labels to body lines. Lines of suppressed paragraphs
 * and of tables are neither labelled nor counted; `start` is the value before
 * the first label. Restart follows the section's `restart` mode.
 */
export function applyLineNumbers(
  document: EditorDocument,
  layout: EditorLayoutDocument,
): EditorLayoutDocument {
  const sections = getDocumentSections(document);
  if (!sections.some((section) => section.lineNumbering)) return layout;

  let counter = { value: 0 };
  let currentSection = -1;
  const pages = layout.pages.map((page): EditorLayoutPage => {
    const sectionIndex = page.sectionIndex ?? 0;
    const config = sections[sectionIndex]?.lineNumbering;
    const sectionChanged = sectionIndex !== currentSection;
    currentSection = sectionIndex;
    if (!config) return page;
    if (
      config.restart === "newPage" ||
      (config.restart === "newSection" && sectionChanged) ||
      (sectionChanged && counter.value === 0)
    ) {
      counter = { value: config.start };
    }
    const distance = config.distance ?? DEFAULT_LINE_NUMBER_DISTANCE_PX;
    return {
      ...page,
      blocks: page.blocks.map((block) =>
        numberBlock(block, document, config.countBy, distance, counter),
      ),
    };
  });
  return { ...layout, pages };
}
