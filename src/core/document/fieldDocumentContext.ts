import type {
  EditorBookmark,
  EditorDocument,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorTableNode,
} from "@/core/model.js";
import {
  getDocumentSections,
  getParagraphText,
  getParagraphLength,
} from "@/core/model.js";
import { buildSegmentTable, buildTableCellLayout } from "@/core/tableLayout.js";
import { collectBodyFieldParagraphs } from "./bodyFieldParagraphs.js";
import type { FieldEvaluationContext } from "./fieldEvaluation.js";

/** Typed projection returned by `createDocumentFieldContext`. */
export interface DocumentFieldContext {
  bookmarkText: (name: string) => string | null | undefined;
  bookmarkPage: (name: string) => number | null | undefined;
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
  // numbering is derived from the same physical page order. Continuous sections
  // share the opening page; when no later section restarts numbering, physical
  // page order remains authoritative. Restarts stay conservatively unknown.
  const continuousNumbering = continuousSectionsContinueNumbering(sections);
  const simpleSections = sections.every(
    (s, i) =>
      i === 0 ||
      !s.breakType ||
      s.breakType === "nextPage" ||
      s.breakType === "evenPage" ||
      s.breakType === "oddPage" ||
      s.breakType === "nextColumn" ||
      (s.breakType === "continuous" && continuousNumbering),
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
    const sectionIndex =
      page.sectionIndex ?? (sections.length === 1 ? 0 : undefined);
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
    if (continuousNumbering) {
      const start = sections[0]?.pageNumbering?.start;
      let nextNumber: number | undefined =
        start === undefined
          ? 1
          : Number.isSafeInteger(start) && start > 0
            ? start
            : undefined;
      // Continuous sections can share a page, and layout attributes that
      // shared page to the opening section. Physical page order is the
      // authoritative sequence when no section restarts numbering.
      for (const page of pages) {
        const fact = facts.get(page.index);
        if (!fact) continue;
        facts.set(page.index, {
          ...fact,
          displayNumber: nextNumber,
        });
        if (nextNumber !== undefined) nextNumber++;
      }
    } else {
      let nextNumber: number | undefined = 1;
      for (const [i, section] of sections.entries()) {
        const group = sectionPages.get(i) ?? [];
        if (!group.length) {
          nextNumber = undefined;
          continue;
        }
        const start = section.pageNumbering?.start;
        if (start !== undefined)
          nextNumber =
            Number.isSafeInteger(start) && start > 0 ? start : undefined;
        const chapter = !!section.pageNumbering?.chapterStyle;
        for (const index of group) {
          facts.set(index, {
            sectionIndex: i,
            sectionPages: group.length,
            displayNumber: chapter ? undefined : nextNumber,
          });
          if (nextNumber !== undefined) nextNumber++;
        }
      }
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
  function bookmarkPage(name: string): number | null | undefined {
    if (!bookmarks.has(name)) return null;
    const bookmark = bookmarks.get(name);
    if (
      !bookmark?.start ||
      bookmark.colFirst !== undefined ||
      bookmark.colLast !== undefined
    )
      return undefined;
    const index = pageIndexAt(
      bookmark.start.paragraphId,
      bookmark.start.offset,
    );
    return index === undefined ? undefined : facts.get(index)?.displayNumber;
  }
  function forPage(pageIndex: number): FieldEvaluationContext {
    const fact = facts.get(pageIndex);
    return {
      pageNumber: fact?.displayNumber,
      totalPages:
        layout && simpleSections && validPageOrder ? pages.length : undefined,
      sectionNumber:
        fact?.sectionIndex === undefined ? undefined : fact.sectionIndex + 1,
      sectionPages: fact?.sectionPages,
      bookmarkText,
      bookmarkPage,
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
    };
  }
  return {
    bookmarkText,
    bookmarkPage,
    pageIndexAt,
    wholeParagraphPage,
    forPage,
    forPosition,
  };
}
