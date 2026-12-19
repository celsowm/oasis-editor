import type {
  EditorBlockNode,
  EditorDocument,
  EditorLayoutDocument,
  EditorLayoutParagraph,
} from "@/core/model.js";
import { getDocumentSections, getRunField } from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import { domTextMeasurer } from "@/ui/textMeasurement.js";
import {
  applyFootnotesToPages,
  buildFootnoteReservations,
  MAX_FOOTNOTE_LAYOUT_ITERATIONS,
  reservationSignature,
} from "./footnotePagination.js";
import { projectBlocksLayout } from "./blocksPagination.js";
import { applyLineNumbers } from "./lineNumbering.js";
import { collectBodyFloatingCharts } from "./floatingNativeCharts.js";
import { createProjectionContext } from "./paragraphPagination.js";
import { projectHeaderFooterBlocks } from "./headerFooterFootnotes.js";
import { projectDocumentSections } from "./sectionPagination.js";
import { injectEndnotesIntoDocument } from "./endnotePagination.js";
import { refreshProjectedFields } from "./fieldResultProjection.js";

function blockContainsNumPagesField(block: EditorBlockNode): boolean {
  if (block.type === "paragraph") {
    return block.runs.some(
      (run): boolean => getRunField(run)?.type === "NUMPAGES",
    );
  }
  return block.rows.some((row): boolean =>
    row.cells.some((cell): boolean =>
      cell.blocks.some(blockContainsNumPagesField),
    ),
  );
}

function documentContainsNumPagesField(document: EditorDocument): boolean {
  return getDocumentSections(document).some((section): boolean =>
    [
      ...(section.header ?? []),
      ...(section.firstPageHeader ?? []),
      ...(section.evenPageHeader ?? []),
      ...section.blocks,
      ...(section.footer ?? []),
      ...(section.firstPageFooter ?? []),
      ...(section.evenPageFooter ?? []),
    ].some(blockContainsNumPagesField),
  );
}

/**
 * `w:mirrorMargins`: even pages swap the left and right margins, and the gutter
 * (kept on the left in the model) moves to the inside edge, i.e. the right.
 * Content width is unchanged, so line layout does not depend on it.
 */
function applyMirroredMargins(
  document: EditorDocument,
  layout: EditorLayoutDocument,
): EditorLayoutDocument {
  if (!document.settings?.mirrorMargins) return layout;
  return {
    ...layout,
    pages: layout.pages.map((page) => {
      if (page.index % 2 === 0) return page;
      const { margins } = page.pageSettings;
      return {
        ...page,
        pageSettings: {
          ...page.pageSettings,
          margins: {
            ...margins,
            left: margins.right,
            right: margins.left + margins.gutter,
            gutter: 0,
          },
        },
      };
    }),
  };
}

export function projectDocumentLayout(
  document: EditorDocument,
  maxPageHeightOverride?: number,
  measuredHeights?: Record<string, number>,
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>,
  options: {
    measurer?: ITextMeasurer;
    /** Body numeric fields measure source caches by default; false retains legacy projection. */
    cachedBodyPageFields?: boolean;
  } = {},
): EditorLayoutDocument {
  return applyMirroredMargins(
    document,
    applyLineNumbers(
      document,
      projectUnmirroredDocumentLayout(
        document,
        maxPageHeightOverride,
        measuredHeights,
        measuredParagraphLayouts,
        options,
      ),
    ),
  );
}

function projectUnmirroredDocumentLayout(
  document: EditorDocument,
  maxPageHeightOverride?: number,
  measuredHeights?: Record<string, number>,
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>,
  options: {
    measurer?: ITextMeasurer;
    /** Body numeric fields measure source caches by default; false retains legacy projection. */
    cachedBodyPageFields?: boolean;
  } = {},
): EditorLayoutDocument {
  const measurer = options.measurer ?? domTextMeasurer;
  const projectionContext = createProjectionContext(
    document.settings?.autoHyphenation
      ? {
          enabled: true,
          zone: document.settings.hyphenationZone,
          consecutiveLimit: document.settings.consecutiveHyphenLimit,
          doNotHyphenateCaps: document.settings.doNotHyphenateCaps,
        }
      : undefined,
    (document.settings?.compatibilityMode ?? 0) >= 15,
  );
  // Endnotes render at the end of the document: append their bodies to the last
  // section's flow so normal pagination lays them out. This derived document is
  // used only for layout; the persisted model is untouched.
  const layoutDocument = injectEndnotesIntoDocument(document);
  const sections = getDocumentSections(layoutDocument);
  const needsTotalPages = documentContainsNumPagesField(layoutDocument);

  const floatingCharts = collectBodyFloatingCharts(document);
  const bodyProjectionContext = { ...projectionContext, floatingCharts };
  const sectionContext = {
    sections,
    documentStyles: document.styles,
    maxPageHeightOverride,
    measuredHeights,
    measuredParagraphLayouts,
    measurer,
    defaultTabStop: document.settings?.defaultTabStop,
    needsTotalPages,
    projectBlocks: projectBlocksLayout,
    projectHeaderFooterBlocks,
    projectionContext,
    bodyProjectionContext:
      options.cachedBodyPageFields !== false
        ? { ...bodyProjectionContext, cachedPageFields: true }
        : bodyProjectionContext,
  };

  const projectedSections = projectDocumentSections(sectionContext);
  let pages = projectedSections.pages;
  const totalPages = projectedSections.totalPages;
  if (
    !document.footnotes ||
    Object.keys(document.footnotes.items).length === 0
  ) {
    return refreshProjectedFields(
      document,
      { pages },
      measurer,
      projectionContext,
    );
  }

  const footnoteContext = {
    document,
    totalPages,
    measuredHeights,
    measuredParagraphLayouts,
    measurer,
    projectBlocks: projectHeaderFooterBlocks,
  };
  let reservations = buildFootnoteReservations(pages, footnoteContext);
  let previousSignature = "";
  for (
    let iteration = 0;
    iteration < MAX_FOOTNOTE_LAYOUT_ITERATIONS;
    iteration += 1
  ) {
    const signature = reservationSignature(reservations);
    if (signature === previousSignature) {
      break;
    }
    previousSignature = signature;
    pages = projectDocumentSections(sectionContext, reservations).pages;
    reservations = buildFootnoteReservations(pages, footnoteContext);
  }

  return refreshProjectedFields(
    document,
    {
      pages: applyFootnotesToPages(pages, footnoteContext),
    },
    measurer,
    projectionContext,
  );
}
