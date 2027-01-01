import type {
  EditorBookmark,
  EditorDocument,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorTableNode,
} from "@/core/model.js";
import {
  getBlockParagraphs,
  getDocumentSections,
  buildListLabels,
  buildListNumberContexts,
  resolveParagraphList,
  getParagraphText,
  getParagraphLength,
} from "@/core/model.js";
import { buildSegmentTable, buildTableCellLayout } from "@/core/tableLayout.js";
import { formatSectionPageLabel } from "@/core/format/pageNumberFormat.js";
import { getHeadingLevel } from "@/core/headings.js";
import { createTocOutlineResolver } from "./tocOutline.js";
import { collectBodyFieldParagraphs } from "./bodyFieldParagraphs.js";
import { scanBibliographyCitations } from "./bibliographyFields.js";
import type { FieldEvaluationContext } from "./fieldEvaluation.js";

/** Typed projection returned by `createDocumentFieldContext`. */
export interface DocumentFieldContext {
  bookmarkText: (name: string) => string | null | undefined;
  bookmarkPage: (name: string) => number | null | undefined;
  pageLabel: (pageIndex: number) => number | string | undefined;
  wholeParagraphPage: (
    paragraphId: string,
    requireSourceText?: boolean,
  ) => number | undefined;
  pageIndexAt: (paragraphId: string, offset: number) => number | undefined;
  forPage: (pageIndex: number) => FieldEvaluationContext;
  forPosition: (paragraphId: string, offset: number) => FieldEvaluationContext;
}

interface PageSegment {
  pageIndex: number;
  start: number;
  end: number;
  text: string;
}
interface PageFacts {
  sectionIndex?: number;
  displayNumber?: number;
  label?: string | number;
  sectionPages?: number;
}

/** A continuous section may share its opening page with the previous section.
 * Numbering can still be derived from physical page order when every section
 * after the first simply continues the sequence: no restart and no chapter
 * numbering. Restarts remain conservatively unresolved. */
export function continuousSectionsContinueNumbering(
  sections: readonly {
    breakType?: string;
    pageNumbering?: { start?: number; chapterStyle?: string };
  }[],
): boolean {
  const hasContinuous = sections.some(
    (s, i) => i > 0 && s.breakType === "continuous",
  );
  if (!hasContinuous) return false;
  return sections.every(
    (s, i) =>
      !s.pageNumbering?.chapterStyle &&
      (i === 0 || s.pageNumbering?.start === undefined),
  );
}

/** Index a document snapshot and its completed layout. No evaluation or cache
 * mutation occurs while building the index. Rebuild for each new snapshot. */
export function createDocumentFieldContext(
  document: EditorDocument,
  layout?: EditorLayoutDocument,
): DocumentFieldContext {
  const sections = getDocumentSections(document);
  const body = collectBodyFieldParagraphs(document);
  const bibliography = document.bibliographySources
    ? scanBibliographyCitations(document)
    : undefined;
  const bibliographyContext: Partial<FieldEvaluationContext> = bibliography
    ? {
        bibliographySources: document.bibliographySources,
        bibliographyCitationOrder: bibliography.order,
      }
    : {};
  const bodyIndex = new Map<string, number>();
  for (const [index, { paragraph }] of body.entries()) {
    bodyIndex.set(paragraph.id, bodyIndex.has(paragraph.id) ? -1 : index);
  }
  const bookmarks = new Map<string, EditorBookmark | null>();
  for (const bookmark of Object.values(document.bookmarks?.items ?? {})) {
    // Duplicate names are ambiguous, not missing.
    bookmarks.set(
      bookmark.name,
      bookmarks.has(bookmark.name) ? null : bookmark,
    );
  }
  const validOffset = (p: EditorParagraphNode, n: number): boolean =>
    Number.isInteger(n) && n >= 0 && n <= getParagraphLength(p);

  let numberContextsCache:
    ReturnType<typeof buildListNumberContexts> | undefined;
  const numberContexts = (): ReturnType<typeof buildListNumberContexts> =>
    (numberContextsCache ??= buildListNumberContexts(document));

  const refPart = (label: string): string =>
    label.trim().replace(/\.+$/, "").trim();

  function bookmarkParagraphNumber(
    name: string,
    mode: "n" | "r" | "w",
    fromParagraphId?: string,
  ): string | null | undefined {
    if (!bookmarks.has(name)) return null;
    const bookmark = bookmarks.get(name);
    if (
      !bookmark?.start ||
      bookmark.colFirst !== undefined ||
      bookmark.colLast !== undefined
    )
      return undefined;
    const target = numberContexts().get(bookmark.start.paragraphId);
    if (!target) {
      return bodyIndex.has(bookmark.start.paragraphId) ? null : undefined;
    }
    const level = target.values.length - 1;
    if (level < 0) return null;
    const own = target.labels[level];
    if (own === undefined) return null;
    let out = refPart(own);
    if (mode === "n") return out;
    const used = (k: number): boolean => target.started[k] === true;
    const from = fromParagraphId
      ? numberContexts().get(fromParagraphId)
      : undefined;
    let first = 0;
    if (mode === "r" && from && from.listKey === target.listKey) {
      while (
        first < level &&
        (!used(first) ||
          (from.values[first] !== undefined &&
            from.values[first] === target.values[first]))
      ) {
        first += 1;
      }
    }
    const shown = new Set(target.shows[level] ?? []);
    let head = level;
    for (let k = level - 1; k >= first; k -= 1) {
      if (shown.has(k) || !used(k)) continue;
      const label = target.labels[k];
      if (label === undefined) continue;
      let prefix = refPart(label);
      const lastChar = prefix.at(-1);
      const firstChar = out[0];
      if (
        lastChar &&
        firstChar &&
        /[A-Za-z0-9]/.test(lastChar) &&
        /[A-Za-z0-9]/.test(firstChar)
      ) {
        prefix = label.trim();
        if (!prefix.endsWith(".") || !target.prefixed[head]) return null;
      }
      if (prefix) head = k;
      out = prefix + out;
      for (const shownLevel of target.shows[k] ?? []) shown.add(shownLevel);
    }
    return out;
  }

  function bookmarkRelativePosition(
    name: string,
    paragraphId: string,
    offset: number,
  ): "above" | "below" | "error" | undefined {
    const bookmark = bookmarks.get(name);
    if (
      !bookmark?.start ||
      !bookmark.end ||
      bookmark.colFirst !== undefined ||
      bookmark.colLast !== undefined
    )
      return undefined;
    const currentIndex = bodyIndex.get(paragraphId);
    const startIndex = bodyIndex.get(bookmark.start.paragraphId);
    const endIndex = bodyIndex.get(bookmark.end.paragraphId);
    if (
      currentIndex === undefined ||
      currentIndex < 0 ||
      startIndex === undefined ||
      startIndex < 0 ||
      endIndex === undefined ||
      endIndex < 0 ||
      startIndex > endIndex
    )
      return undefined;
    const compare = (
      index: number,
      posOffset: number,
      targetIndex: number,
      targetOffset: number,
    ): number =>
      index === targetIndex ? posOffset - targetOffset : index - targetIndex;
    const afterStart =
      compare(currentIndex, offset, startIndex, bookmark.start.offset) >= 0;
    const beforeEnd =
      compare(currentIndex, offset, endIndex, bookmark.end.offset) <= 0;
    if (afterStart && beforeEnd) return "error";
    return afterStart ? "above" : "below";
  }

  function bookmarkText(name: string): string | null | undefined {
    if (!bookmarks.has(name)) return null;
    const bookmark = bookmarks.get(name);
    if (
      !bookmark?.start ||
      bookmark.colFirst !== undefined ||
      bookmark.colLast !== undefined
    )
      return undefined;
    const start = bookmark.start,
      end = bookmark.end ?? start;
    const first = bodyIndex.get(start.paragraphId),
      last = bodyIndex.get(end.paragraphId);
    if (first === undefined || last === undefined || first < 0 || first > last)
      return undefined;
    const a = body[first]!,
      b = body[last]!;
    if (
      !validOffset(a.paragraph, start.offset) ||
      !validOffset(b.paragraph, end.offset) ||
      (first === last && start.offset > end.offset)
    )
      return undefined;
    // A bookmark may span sections but cannot cross cell or table boundaries.
    if (a.scope !== b.scope) return undefined;
    const pieces: string[] = [];
    for (let i = first; i <= last; i++) {
      const p = body[i]!.paragraph;
      const left = i === first ? start.offset : 0,
        right = i === last ? end.offset : getParagraphLength(p);
      let offset = 0;
      for (const run of p.runs) {
        const next = offset + run.text.length;
        if (
          (offset < right &&
            next > left &&
            run.text.length > 0 &&
            (run.kind !== "text" || run.revision || run.styles?.hidden)) ||
          (offset >= left &&
            offset <= right &&
            (run.kind === "fieldChar" || run.kind === "fieldInstruction"))
        )
          return undefined;
        offset = next;
      }
      pieces.push(getParagraphText(p).slice(left, right));
    }
    return pieces.join("\n");
  }

  const pages = layout?.pages ?? [];
  const facts = new Map<number, PageFacts>();
  const segments = new Map<string, PageSegment[]>();
  const sectionPages = new Map<number, number[]>();
  // evenPage/oddPage insert real parity filler pages and nextColumn starts a
  // new physical page (WordCraft 0.18.1 measured both), so their display
  // numbering is derived from the same physical page order. A continuous
  // section shares its opening page with the previous section; layout keeps
  // that page attributed to the opening section, so the continuous section's
  // restart applies from the first following page (matching WordCraft).
  const simpleSections = sections.every(
    (s, i) =>
      i === 0 ||
      !s.breakType ||
      s.breakType === "nextPage" ||
      s.breakType === "evenPage" ||
      s.breakType === "oddPage" ||
      s.breakType === "nextColumn" ||
      s.breakType === "continuous",
  );
  const validPageOrder = pages.every(
    (p, i) =>
      p.index === i &&
      (p.sectionIndex !== undefined || sections.length === 1) &&
      (p.sectionIndex ?? 0) >= 0 &&
      (p.sectionIndex ?? 0) < sections.length &&
      (i === 0 || (pages[i - 1]!.sectionIndex ?? 0) <= (p.sectionIndex ?? 0)),
  );
  const addSegment = (id: string, segment: PageSegment): void => {
    const group = segments.get(id) ?? [];
    group.push(segment);
    segments.set(id, group);
  };
  const addTableSegments = (
    table: EditorTableNode,
    pageIndex: number,
  ): void => {
    for (const { cell } of buildTableCellLayout(table)) {
      for (const block of cell.blocks) {
        if (block.type === "table") {
          addTableSegments(block, pageIndex);
          continue;
        }
        const entry = body[bodyIndex.get(block.id) ?? -1];
        if (!entry) continue;
        // Sliced cell paragraphs are copies without a complete source range.
        // Repeated headers have multiple occurrences and fail coverage below.
        const text = getParagraphText(block);
        addSegment(block.id, {
          pageIndex,
          start: 0,
          end: entry.paragraph === block ? text.length : -1,
          text,
        });
      }
    }
  };
  for (const page of pages) {
    const firstBlock = page.blocks[0];
    const firstParagraph =
      firstBlock?.blockType === "paragraph" && firstBlock.layout
        ? (firstBlock.sourceBlock as EditorParagraphNode)
        : firstBlock
          ? getBlockParagraphs(firstBlock.sourceBlock)[0]
          : undefined;
    const contentSectionIndex = firstParagraph
      ? body[bodyIndex.get(firstParagraph.id) ?? -1]?.sectionIndex
      : undefined;
    const sectionIndex =
      contentSectionIndex ??
      page.sectionIndex ??
      (sections.length === 1 ? 0 : undefined);
    facts.set(page.index, { sectionIndex });
    if (sectionIndex !== undefined) {
      const group = sectionPages.get(sectionIndex) ?? [];
      group.push(page.index);
      sectionPages.set(sectionIndex, group);
    }
    for (const block of page.blocks) {
      if (block.sourceBlock.type === "table") {
        const table = block.tableSegment
          ? buildSegmentTable(block.sourceBlock, block.tableSegment)
          : block.sourceBlock;
        addTableSegments(table, page.index);
        continue;
      }
      if (
        block.blockType !== "paragraph" ||
        !block.layout ||
        !bodyIndex.has(block.layout.paragraphId)
      )
        continue;
      const p = block.layout;
      const start = p.startOffset ?? 0,
        end = p.endOffset ?? start + p.text.length;
      addSegment(p.paragraphId, {
        pageIndex: page.index,
        start,
        end,
        text: p.text,
      });
    }
  }
  if (simpleSections && validPageOrder) {
    let nextNumber: number | undefined = 1;
    let previousSectionIndex: number | undefined;
    for (const [pagePosition, page] of pages.entries()) {
      const fact = facts.get(page.index);
      if (!fact) continue;
      const sectionIndex = fact.sectionIndex;
      if (pagePosition === 0) {
        const start =
          sectionIndex === undefined
            ? undefined
            : sections[sectionIndex]?.pageNumbering?.start;
        nextNumber =
          start === undefined
            ? 1
            : Number.isSafeInteger(start) && start > 0
              ? start
              : undefined;
      } else if (sectionIndex !== previousSectionIndex) {
        const start =
          sectionIndex === undefined
            ? undefined
            : sections[sectionIndex]?.pageNumbering?.start;
        if (start !== undefined) {
          nextNumber =
            Number.isSafeInteger(start) && start > 0 ? start : undefined;
        } else if (nextNumber !== undefined) {
          nextNumber++;
        }
      } else if (nextNumber !== undefined) {
        nextNumber++;
      }
      const group =
        sectionIndex === undefined ? undefined : sectionPages.get(sectionIndex);
      facts.set(page.index, {
        ...fact,
        ...(group ? { sectionPages: group.length } : {}),
        displayNumber: nextNumber,
      });
      previousSectionIndex = sectionIndex;
    }
  }

  // Chapter numbers come from the last numbered heading of the requested
  // level on or before the physical page, including headings in earlier sections.
  const chapterLevels = sections.map(({ pageNumbering }) => {
    const style = pageNumbering?.chapterStyle;
    if (!style) return undefined;
    return (
      getHeadingLevel(style) ?? (/^[1-9]$/.test(style) ? Number(style) : null)
    );
  });
  const chapters = new Map<number, Map<number, string>>();
  if (chapterLevels.some(Boolean)) {
    const outline = createTocOutlineResolver(document);
    const labels = buildListLabels(document);
    for (const { paragraph } of body) {
      const level = outline(paragraph);
      if (!level || !chapterLevels.includes(level)) continue;
      const page = segments.get(paragraph.id)?.[0]?.pageIndex;
      if (page === undefined) continue;
      const headings = chapters.get(page) ?? new Map<number, string>();
      const number =
        resolveParagraphList(paragraph, document.styles)?.kind === "ordered"
          ? labels.get(paragraph.id)?.replace(/[.)\s]+$/, "")
          : undefined;
      headings.set(level, number ?? "");
      chapters.set(page, headings);
    }
  }
  const currentChapter = new Map<number, string>();
  const separators = new Map([
    ["hyphen", "-"],
    ["period", "."],
    ["colon", ":"],
    ["emDash", "—"],
    ["enDash", "–"],
  ]);
  for (const [page, fact] of facts) {
    for (const [level, number] of chapters.get(page) ?? [])
      currentChapter.set(level, number);
    if (fact.displayNumber === undefined || fact.sectionIndex === undefined)
      continue;
    const numbering = sections[fact.sectionIndex]?.pageNumbering;
    const label = formatSectionPageLabel(fact.displayNumber, numbering?.format);
    const level = chapterLevels[fact.sectionIndex];
    if (level === undefined) {
      fact.label = label;
    } else if (level && label !== undefined) {
      const chapter = currentChapter.get(level);
      const separator = separators.get(numbering?.chapterSeparator ?? "hyphen");
      if (chapter && separator) fact.label = chapter + separator + label;
    }
  }

  function coveredSegments(
    paragraphId: string,
    requireSourceText: boolean,
  ): PageSegment[] | undefined {
    const paragraph = body[bodyIndex.get(paragraphId) ?? -1]?.paragraph;
    const group = segments.get(paragraphId);
    if (!paragraph || !group?.length) return undefined;
    const source = requireSourceText ? getParagraphText(paragraph) : undefined;
    let cursor = 0;
    for (const segment of group) {
      if (
        segment.start !== cursor ||
        segment.end < segment.start ||
        segment.end - segment.start !== segment.text.length ||
        (source !== undefined &&
          segment.text !== source.slice(segment.start, segment.end))
      )
        return undefined;
      cursor = segment.end;
    }
    return cursor === getParagraphLength(paragraph) ? group : undefined;
  }

  // The painter can substitute a same-length result. F9 needs its physical
  // page, whereas bookmark offsets require exact source text.
  function wholeParagraphPage(
    paragraphId: string,
    requireSourceText = false,
  ): number | undefined {
    const group = coveredSegments(paragraphId, requireSourceText);
    if (group?.length !== 1) return undefined;
    return group[0]!.pageIndex;
  }

  function pageIndexAt(
    paragraphId: string,
    offset: number,
  ): number | undefined {
    const group = coveredSegments(paragraphId, true);
    if (!group || !Number.isInteger(offset) || offset < 0) return undefined;
    const result =
      group.find((s) => s.start <= offset && offset < s.end) ??
      (offset === group.at(-1)?.end ? group.at(-1) : undefined);
    return result?.pageIndex;
  }
  function bookmarkPageIndex(name: string): number | null | undefined {
    if (!bookmarks.has(name)) return null;
    const bookmark = bookmarks.get(name);
    if (
      !bookmark?.start ||
      bookmark.colFirst !== undefined ||
      bookmark.colLast !== undefined
    )
      return undefined;
    return pageIndexAt(bookmark.start.paragraphId, bookmark.start.offset);
  }
  function bookmarkPage(name: string): number | null | undefined {
    const index = bookmarkPageIndex(name);
    return index == null ? index : facts.get(index)?.displayNumber;
  }
  function bookmarkPageLabel(name: string): number | string | null | undefined {
    const index = bookmarkPageIndex(name);
    return index == null ? index : facts.get(index)?.label;
  }
  function forPage(pageIndex: number): FieldEvaluationContext {
    const fact = facts.get(pageIndex);
    return {
      ...bibliographyContext,
      decimalSymbol: document.settings?.decimalSymbol,
      pageNumber: fact?.displayNumber,
      pageLabel: fact?.label,
      bookmarkPageLabel,
      totalPages:
        layout && simpleSections && validPageOrder ? pages.length : undefined,
      sectionNumber:
        fact?.sectionIndex === undefined ? undefined : fact.sectionIndex + 1,
      sectionPages: fact?.sectionPages,
      bookmarkText,
      bookmarkPage,
      bookmarkParagraphNumber: (name, mode) =>
        bookmarkParagraphNumber(name, mode),
    };
  }
  function forPosition(
    paragraphId: string,
    offset: number,
  ): FieldEvaluationContext {
    const entry = bodyIndex.get(paragraphId);
    const index = pageIndexAt(paragraphId, offset);
    const context =
      index === undefined
        ? {
            ...bibliographyContext,
            decimalSymbol: document.settings?.decimalSymbol,
            totalPages:
              layout && simpleSections && validPageOrder
                ? pages.length
                : undefined,
            bookmarkText,
            bookmarkPage,
          }
        : forPage(index);
    const sectionIndex =
      entry === undefined ? undefined : body[entry]?.sectionIndex;
    return {
      ...context,
      sectionNumber: sectionIndex === undefined ? undefined : sectionIndex + 1,
      currentParagraphId: paragraphId,
      currentOffset: offset,
      bookmarkParagraphNumber: (name, mode) =>
        bookmarkParagraphNumber(name, mode, paragraphId),
      bookmarkRelativePosition: (name, fromParagraphId, fromOffset) =>
        bookmarkRelativePosition(name, fromParagraphId, fromOffset),
    };
  }
  return {
    bookmarkText,
    bookmarkPage,
    pageIndexAt,
    pageLabel: (pageIndex) => facts.get(pageIndex)?.label,
    wholeParagraphPage,
    forPage,
    forPosition,
  };
}
