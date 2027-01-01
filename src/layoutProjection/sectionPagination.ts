import { sectionBodyMode, sectionBodySettings } from "./sectionBodyFlow.js";
import { applySectionLineGrid } from "./sectionLineGrid.js";
import type {
  EditorBlockNode,
  EditorDocument,
  EditorLayoutBlock,
  EditorLayoutPage,
  EditorLayoutParagraph,
  EditorNamedStyle,
  EditorPageSettings,
  EditorSection,
} from "@/core/model.js";
import {
  getPageBodyBottom,
  getPageBodyTop,
  getPageContentWidth,
} from "@/core/model.js";
import type { ITextMeasurer } from "@/core/engine.js";
import type { HeaderFooterBlockProjector } from "./headerFooterLayoutContext.js";
import type { LayoutProjectionContext } from "./paragraphPagination.js";

export type BlocksLayoutProjector = (context: {
  blocks: EditorBlockNode[];
  pageSettings: EditorSection["pageSettings"];
  maxPageHeight: number;
  measuredHeights?: Record<string, number>;
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>;
  styles?: Record<string, EditorNamedStyle>;
  pageOffset?: number;
  totalPages?: number;
  existingPages?: EditorLayoutPage[];
  layoutMode?: "fast" | "wordParity";
  measurer?: ITextMeasurer;
  reservedHeightByPageIndex?: Map<number, number>;
  defaultTabStop?: number;
  balanceTrailingColumns?: boolean;
  projectionContext?: LayoutProjectionContext;
}) => EditorLayoutPage[];

export interface SectionPaginationContext {
  sections: EditorSection[];
  documentStyles?: EditorDocument["styles"];
  maxPageHeightOverride?: number;
  measuredHeights?: Record<string, number>;
  measuredParagraphLayouts?: Record<string, EditorLayoutParagraph>;
  measurer: ITextMeasurer;
  defaultTabStop?: number;
  needsTotalPages: boolean;
  bodyProjectionContext?: LayoutProjectionContext;
  projectBlocks: BlocksLayoutProjector;
  projectHeaderFooterBlocks: HeaderFooterBlockProjector;
  projectionContext?: LayoutProjectionContext;
}

export interface SectionPaginationResult {
  pages: EditorLayoutPage[];
  totalPages?: number;
}

/**
 * OX-031 slice A — index of the first page a section may occupy.
 *
 * `nextFree` is the 0-based index after the previous section. Word's
 * `evenPage`/`oddPage` breaks start at the next even/odd *page number*, so a
 * filler page is required when parity does not match. `continuous` reuses the
 * previous page; single-column `nextColumn` behaves like `nextPage`.
 */
export function resolveSectionStartPageIndex(
  breakType: EditorSection["breakType"],
  nextFree: number,
): number {
  const free = Math.max(0, nextFree);
  switch (breakType) {
    case "continuous":
      return Math.max(0, free - 1);
    case "evenPage":
      return free % 2 === 1 ? free : free + 1;
    case "oddPage":
      return free % 2 === 0 ? free : free + 1;
    case "nextColumn":
    case "nextPage":
    default:
      return free;
  }
}

/** Empty page inserted by an even/odd section break; it belongs to the previous section. */
function createFillerPage(
  index: number,
  section: EditorSection,
  pageHeight: number,
): EditorLayoutPage {
  return {
    id: `page:${index + 1}`,
    index,
    sectionIndex: -1,
    height: pageHeight,
    maxHeight: pageHeight,
    blocks: [],
    pageSettings: section.pageSettings,
  };
}

function getProjectedBlocksHeight(
  blocks: EditorLayoutBlock[] | undefined,
): number {
  if (!blocks || blocks.length === 0) {
    return 0;
  }
  return blocks.reduce((sum, block): number => sum + block.estimatedHeight, 0);
}

/** Vertical section justification is applied after fitting the body and reserving footnotes. */
function alignPageBody(
  page: EditorLayoutPage,
  alignment: EditorSection["verticalAlignment"],
): void {
  if (!alignment || alignment === "top" || page.height <= 0) return;
  const free = Math.max(0, page.maxHeight - page.height);
  if (alignment === "center" || alignment === "bottom") {
    page.bodyTop =
      (page.bodyTop ?? 0) + (alignment === "center" ? free / 2 : free);
    return;
  }
  const columns = new Map<number, EditorLayoutBlock[]>();
  for (const block of page.blocks) {
    if (block.estimatedHeight <= 0) continue;
    const column = block.columnIndex ?? 0;
    const blocks = columns.get(column) ?? [];
    blocks.push(block);
    columns.set(column, blocks);
  }
  for (const blocks of columns.values()) {
    if (blocks.length < 2) continue;
    const gap =
      Math.max(0, page.maxHeight - getProjectedBlocksHeight(blocks)) /
      (blocks.length - 1);
    for (const block of blocks.slice(0, -1)) block.estimatedHeight += gap;
    page.height = page.maxHeight;
  }
}

function selectSectionHeaderBlocks(
  section: EditorSection,
  pageIndexInSection: number,
  globalPageIndex: number,
): EditorBlockNode[] | undefined {
  const isFirstPageOfSection = pageIndexInSection === 0;
  const isEvenPageNumber = (globalPageIndex + 1) % 2 === 0;
  if (isFirstPageOfSection && section.firstPageHeader) {
    return section.firstPageHeader;
  }
  if (isEvenPageNumber && section.evenPageHeader) {
    return section.evenPageHeader;
  }
  return section.header;
}

function selectSectionFooterBlocks(
  section: EditorSection,
  pageIndexInSection: number,
  globalPageIndex: number,
): EditorBlockNode[] | undefined {
  const isFirstPageOfSection = pageIndexInSection === 0;
  const isEvenPageNumber = (globalPageIndex + 1) % 2 === 0;
  if (isFirstPageOfSection && section.firstPageFooter) {
    return section.firstPageFooter;
  }
  if (isEvenPageNumber && section.evenPageFooter) {
    return section.evenPageFooter;
  }
  return section.footer;
}

function resolveEffectiveVerticalMetrics(
  pageSettings: EditorPageSettings,
  headerBlocks: EditorLayoutBlock[] | undefined,
  footerBlocks: EditorLayoutBlock[] | undefined,
): {
  bodyTop: number;
  bodyBottom: number;
  contentHeight: number;
  headerTop: number;
  footerTop: number;
} {
  const staticBodyTop = getPageBodyTop(pageSettings);
  const staticBodyBottom = getPageBodyBottom(pageSettings);
  const headerHeight = getProjectedBlocksHeight(headerBlocks);
  const footerHeight = getProjectedBlocksHeight(footerBlocks);

  const headerTop = pageSettings.margins.header;
  const footerTop =
    pageSettings.height - pageSettings.margins.footer - footerHeight;

  const headerOccupiedBottom =
    headerHeight > 0
      ? Math.min(pageSettings.height, headerTop + headerHeight)
      : 0;
  const footerOccupiedTop =
    footerHeight > 0 ? Math.max(0, footerTop) : pageSettings.height;
  const bodyTop = Math.max(staticBodyTop, headerOccupiedBottom);
  const bodyBottom = Math.max(
    bodyTop,
    Math.min(staticBodyBottom, footerOccupiedTop),
  );
  return {
    bodyTop,
    bodyBottom,
    headerTop,
    footerTop,
    contentHeight: Math.max(24, Math.floor(bodyBottom - bodyTop)),
  };
}

function createHeaderFooterVariantProjector(context: SectionPaginationContext) {
  return (
    blocks: EditorBlockNode[] | undefined,
    contentWidth: number,
    pageIndex?: number,
    totalPageCount?: number,
  ): EditorLayoutBlock[] | undefined =>
    blocks
      ? context.projectHeaderFooterBlocks(blocks, {
          pageIndex,
          totalPages: totalPageCount,
          measuredHeights: context.measuredHeights,
          measuredParagraphLayouts: context.measuredParagraphLayouts,
          styles: context.documentStyles,
          contentWidth,
          measurer: context.measurer,
          defaultTabStop: context.defaultTabStop,
          projectionContext: context.projectionContext,
        })
      : undefined;
}

function projectTallestHeaderVariant(
  section: EditorSection,
  contentWidth: number,
  projectHeaderFooterVariant: ReturnType<
    typeof createHeaderFooterVariantProjector
  >,
): EditorLayoutBlock[] {
  const variants = [
    section.header,
    section.firstPageHeader,
    section.evenPageHeader,
  ]
    .map((blocks): EditorLayoutBlock[] | undefined =>
      projectHeaderFooterVariant(blocks, contentWidth),
    )
    .filter((blocks): blocks is EditorLayoutBlock[] => !!blocks);
  return variants.sort(
    (a, b): number => getProjectedBlocksHeight(b) - getProjectedBlocksHeight(a),
  )[0];
}

function projectTallestFooterVariant(
  section: EditorSection,
  contentWidth: number,
  projectHeaderFooterVariant: ReturnType<
    typeof createHeaderFooterVariantProjector
  >,
): EditorLayoutBlock[] {
  const variants = [
    section.footer,
    section.firstPageFooter,
    section.evenPageFooter,
  ]
    .map((blocks): EditorLayoutBlock[] | undefined =>
      projectHeaderFooterVariant(blocks, contentWidth),
    )
    .filter((blocks): blocks is EditorLayoutBlock[] => !!blocks);
  return variants.sort(
    (a, b): number => getProjectedBlocksHeight(b) - getProjectedBlocksHeight(a),
  )[0];
}

/** Word balances a column section's last page only before a continuous break. */
function followedByContinuousSection(
  sections: SectionPaginationContext["sections"],
  index: number,
): boolean {
  const next = sections[index + 1];
  return (
    next?.breakType === "continuous" &&
    sectionBodyMode(sections[index]!) === sectionBodyMode(next)
  );
}

function calculateTotalPages(
  context: SectionPaginationContext,
  projectHeaderFooterVariant: ReturnType<
    typeof createHeaderFooterVariantProjector
  >,
): number {
  let currentTotal = 0;
  const activePages: EditorLayoutPage[] = [];
  for (const [sectionIndex, section] of context.sections.entries()) {
    const contentWidth = getPageContentWidth(section.pageSettings);
    const headerBlocks = projectTallestHeaderVariant(
      section,
      contentWidth,
      projectHeaderFooterVariant,
    );
    const footerBlocks = projectTallestFooterVariant(
      section,
      contentWidth,
      projectHeaderFooterVariant,
    );
    const metrics = resolveEffectiveVerticalMetrics(
      section.pageSettings,
      headerBlocks,
      footerBlocks,
    );
    const bodySettings = sectionBodySettings(section, metrics);
    const pageHeight =
      context.maxPageHeightOverride ??
      (bodySettings === section.pageSettings
        ? metrics.contentHeight
        : getPageContentWidth(section.pageSettings));
    const startIndex = resolveSectionStartPageIndex(
      section.breakType === "continuous" &&
        sectionIndex > 0 &&
        !followedByContinuousSection(context.sections, sectionIndex - 1)
        ? "nextPage"
        : section.breakType,
      currentTotal,
    );
    if (startIndex > currentTotal) currentTotal = startIndex;
    const isContinuous = startIndex < currentTotal;

    const sectionPages = context.projectBlocks({
      blocks: applySectionLineGrid(
        section,
        context.projectionContext?.adjustLineHeightInTable,
      ),
      pageSettings: bodySettings,
      maxPageHeight: pageHeight,
      measuredHeights:
        bodySettings === section.pageSettings
          ? context.measuredHeights
          : undefined,
      measuredParagraphLayouts:
        bodySettings === section.pageSettings
          ? context.measuredParagraphLayouts
          : undefined,
      pageOffset: isContinuous ? currentTotal - 1 : currentTotal,
      existingPages: isContinuous ? [activePages[activePages.length - 1]] : [],
      balanceTrailingColumns: followedByContinuousSection(
        context.sections,
        sectionIndex,
      ),
      measurer: context.measurer,
      defaultTabStop: context.defaultTabStop,
      projectionContext:
        context.bodyProjectionContext ?? context.projectionContext,
    });

    if (isContinuous) {
      activePages.pop();
      activePages.push(...sectionPages);
      currentTotal = activePages.length;
    } else {
      activePages.push(...sectionPages);
      currentTotal = activePages.length;
    }
  }
  return currentTotal;
}

function projectAllPages(
  context: SectionPaginationContext,
  totalPages: number | undefined,
  projectHeaderFooterVariant: ReturnType<
    typeof createHeaderFooterVariantProjector
  >,
  reservedHeightByPageIndex?: Map<number, number>,
): EditorLayoutPage[] {
  const allPages: EditorLayoutPage[] = [];

  for (const [sectionIndex, section] of context.sections.entries()) {
    const contentWidth = getPageContentWidth(section.pageSettings);
    const sectionHeaderBlocks = projectTallestHeaderVariant(
      section,
      contentWidth,
      projectHeaderFooterVariant,
    );
    const sectionFooterBlocks = projectTallestFooterVariant(
      section,
      contentWidth,
      projectHeaderFooterVariant,
    );
    const sectionMetrics = resolveEffectiveVerticalMetrics(
      section.pageSettings,
      sectionHeaderBlocks,
      sectionFooterBlocks,
    );
    const bodySettings = sectionBodySettings(section, sectionMetrics);
    const mode = sectionBodyMode(section);
    const pageHeight =
      context.maxPageHeightOverride ??
      (mode
        ? getPageContentWidth(section.pageSettings)
        : sectionMetrics.contentHeight);
    const nextFree = allPages.length;
    const startIndex = resolveSectionStartPageIndex(
      section.breakType === "continuous" &&
        sectionIndex > 0 &&
        !followedByContinuousSection(context.sections, sectionIndex - 1)
        ? "nextPage"
        : section.breakType,
      nextFree,
    );
    if (startIndex > nextFree) {
      const previousSection = context.sections[sectionIndex - 1] ?? section;
      const previousWidth = getPageContentWidth(previousSection.pageSettings);
      for (let index = nextFree; index < startIndex; index += 1) {
        const filler = createFillerPage(index, previousSection, pageHeight);
        filler.sectionIndex = Math.max(0, sectionIndex - 1);
        filler.headerBlocks =
          projectHeaderFooterVariant(
            selectSectionHeaderBlocks(previousSection, index, index),
            previousWidth,
            index,
            totalPages,
          ) ?? undefined;
        filler.footerBlocks =
          projectHeaderFooterVariant(
            selectSectionFooterBlocks(previousSection, index, index),
            previousWidth,
            index,
            totalPages,
          ) ?? undefined;
        allPages.push(filler);
      }
    }
    const isContinuous = startIndex < allPages.length;
    const sectionPageOffset = isContinuous
      ? allPages.length - 1
      : allPages.length;

    const sectionPages = context.projectBlocks({
      blocks: applySectionLineGrid(
        section,
        context.projectionContext?.adjustLineHeightInTable,
      ),
      pageSettings: bodySettings,
      maxPageHeight: pageHeight,
      measuredHeights:
        bodySettings === section.pageSettings
          ? context.measuredHeights
          : undefined,
      measuredParagraphLayouts:
        bodySettings === section.pageSettings
          ? context.measuredParagraphLayouts
          : undefined,
      styles: context.documentStyles,
      pageOffset: sectionPageOffset,
      totalPages,
      existingPages: isContinuous ? [allPages[allPages.length - 1]] : [],
      balanceTrailingColumns: followedByContinuousSection(
        context.sections,
        sectionIndex,
      ),
      measurer: context.measurer,
      reservedHeightByPageIndex,
      defaultTabStop: context.defaultTabStop,
      projectionContext:
        context.bodyProjectionContext ?? context.projectionContext,
    });

    // A continuous section shares a physical page: WordCraft attributes that
    // page to the section that opened it, so keep the earlier section index.
    const sharedSectionIndex = isContinuous
      ? allPages[allPages.length - 1]?.sectionIndex
      : undefined;
    if (isContinuous) {
      allPages.pop();
    }

    for (const page of sectionPages) {
      page.sectionIndex = sharedSectionIndex ?? sectionIndex;
      const pageIndexInSection = page.index - sectionPageOffset;
      if (mode) page.pageSettings = section.pageSettings;
      const pageContentWidth = getPageContentWidth(page.pageSettings);
      const headerBlocks =
        projectHeaderFooterVariant(
          selectSectionHeaderBlocks(
            section,
            Math.max(0, pageIndexInSection),
            page.index,
          ),
          pageContentWidth,
          page.index,
          totalPages,
        ) ?? page.headerBlocks;
      const footerBlocks =
        projectHeaderFooterVariant(
          selectSectionFooterBlocks(
            section,
            Math.max(0, pageIndexInSection),
            page.index,
          ),
          pageContentWidth,
          page.index,
          totalPages,
        ) ?? page.footerBlocks;

      const pageMetrics = resolveEffectiveVerticalMetrics(
        page.pageSettings,
        headerBlocks,
        footerBlocks,
      );
      const reservedHeight = reservedHeightByPageIndex?.get(page.index) ?? 0;
      page.headerBlocks = headerBlocks;
      page.footerBlocks = footerBlocks;
      page.bodyTop = pageMetrics.bodyTop;
      page.bodyBottom = Math.max(
        pageMetrics.bodyTop,
        pageMetrics.bodyBottom - reservedHeight,
      );
      page.headerTop = pageMetrics.headerTop;
      page.footerTop = pageMetrics.footerTop;
      page.maxHeight = Math.max(
        24,
        (mode
          ? pageHeight
          : (context.maxPageHeightOverride ?? pageMetrics.contentHeight)) -
          reservedHeight,
      );
      if (mode) page.bodyTop = bodySettings.margins.top;
      alignPageBody(
        page,
        context.sections[page.sectionIndex ?? sectionIndex]?.verticalAlignment,
      );
      if (mode) {
        page.bodyFlow = {
          mode,
          pageSettings: bodySettings,
          top: page.bodyTop!,
        };
        page.bodyTop = pageMetrics.bodyTop;
      }
      allPages.push(page);
    }
  }

  return allPages;
}

export function projectDocumentSections(
  context: SectionPaginationContext,
  reservedHeightByPageIndex?: Map<number, number>,
): SectionPaginationResult {
  const projectHeaderFooterVariant =
    createHeaderFooterVariantProjector(context);
  const totalPages = context.needsTotalPages
    ? calculateTotalPages(context, projectHeaderFooterVariant)
    : undefined;

  return {
    totalPages,
    pages: projectAllPages(
      context,
      totalPages,
      projectHeaderFooterVariant,
      reservedHeightByPageIndex,
    ),
  };
}
