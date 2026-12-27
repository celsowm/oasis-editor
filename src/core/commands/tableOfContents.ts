import type {
  EditorBlockNode,
  EditorFieldChar,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorSection,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getActiveSectionIndex,
  getActiveZone,
  getBlockParagraphs,
  getDocumentSections,
  getParagraphText,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import {
  PT_PER_PX as PX_TO_PT,
  TWIPS_PER_INCH,
  PX_PER_INCH,
} from "@/core/units.js";
import { roundTo } from "@/utils/round.js";
import { getHeadingLevel } from "@/core/headings.js";
import {
  collectTcOccurrences,
  type TcOccurrence,
} from "@/core/document/tcEntries.js";
import { createTocOutlineResolver } from "@/core/document/tocOutline.js";
import { isValidTocPageLabel } from "@/core/format/pageNumberFormat.js";
import {
  findQualifiedTocRegion,
  createTocPageNumberResolver,
  type TocFieldSettings,
} from "@/core/document/tocFields.js";
import type { EditorLayoutDocument } from "@/core/model.js";
import { createEditorParagraph, createEditorRun } from "@/core/editorState.js";
import { clampPosition } from "@/core/selection.js";
import { withSelection } from "@/core/selection/rangeEditing.js";

/** Default TOC scope: outline levels 1–3, matching Word's `TOC \o "1-3"`. */
export const DEFAULT_TOC_MAX_LEVEL = 3;

/** Field instruction emitted for a generated table of contents. */
const tocInstruction = (maxLevel: number): string =>
  ` TOC \\o "1-${maxLevel}" \\h \\z \\u `;

const twipsToPx = (twips: number): number =>
  Math.round((twips / TWIPS_PER_INCH) * PX_PER_INCH);

/** A heading captured for a TOC entry. */
export interface TocHeading {
  id: string;
  level: number;
  text: string;
  tc?: TcOccurrence;
}

/** Page number resolver: heading paragraph id → printed page number. */
export type TocPageNumberResolver = (
  headingId: string,
  tc?: TcOccurrence,
) => number | string | undefined;

function bodyParagraphs(state: EditorState): EditorParagraphNode[] {
  return getDocumentSections(state.document).flatMap((section) =>
    section.blocks.flatMap(getBlockParagraphs),
  );
}

/**
 * Collect heading paragraphs (levels 1..maxLevel) in document order. Headings
 * are detected case-insensitively via {@link getHeadingLevel}, so both the
 * editor's own `heading1` and Word's imported `Heading1` styles qualify.
 */
export function collectTocHeadings(
  state: EditorState,
  maxLevel = DEFAULT_TOC_MAX_LEVEL,
): TocHeading[] {
  const headings: TocHeading[] = [];
  for (const paragraph of bodyParagraphs(state)) {
    const level = getHeadingLevel(paragraph.style?.styleId);
    if (level === null || level > maxLevel) continue;
    const text = getParagraphText(paragraph).trim();
    if (!text) continue;
    headings.push({ id: paragraph.id, level, text });
  }
  return headings;
}

/** Resolve explicit TOC style names against the paragraph-style catalog.
 * Refuse missing/ambiguous names and conflicting mappings; never silently
 * remove an imported cache because a style could not be resolved.
 */
export function collectQualifiedTocHeadings(
  state: EditorState,
  options: TocFieldSettings,
  maxLevel = 9,
): TocHeading[] | undefined {
  if (
    maxLevel < options.endLevel ||
    options.styleMappings?.some((m) => m.level > maxLevel)
  )
    return undefined;
  if (options.tcIdentifier !== undefined) {
    // Refuse entire main stories with unqualified containers instead of silently
    // excluding TC fields inside tables, text boxes or opaque inline objects.
    const sections = getDocumentSections(state.document);
    if (
      sections.some((s) =>
        s.blocks.some(
          (b) =>
            b.type !== "paragraph" ||
            b.runs.some((r) => r.kind === "textBox" || r.kind === "opaque"),
        ),
      )
    )
      return undefined;
    const occurrences = collectTcOccurrences(state.document);
    if (!occurrences) return undefined;
    // Default/unlabelled TC classification is not yet qualified for a C table.
    if (
      options.tcIdentifier === "C" &&
      occurrences.some((e) => e.identifier === undefined)
    )
      return undefined;
    const [first, last] = options.tcMixedRange ?? [
      options.startLevel,
      options.endLevel,
    ];
    if (last > maxLevel) return undefined;
    const markers: TocHeading[] = occurrences
      .filter(
        (e) =>
          e.identifier?.toUpperCase() === options.tcIdentifier &&
          e.level >= first &&
          e.level <= last,
      )
      .map((e) => ({ id: e.paragraphId, level: e.level, text: e.text, tc: e }));
    if (!options.tcMixedRange) return markers;
    const {
      tcIdentifier: _identifier,
      tcMixedRange: _range,
      ...paragraphOptions
    } = options;
    const headings = collectQualifiedTocHeadings(
      state,
      paragraphOptions,
      maxLevel,
    );
    if (!headings) return undefined;
    const order = new Map<string, number>(),
      cacheIds = new Set<string>();
    for (const section of sections) {
      const region = findQualifiedTocRegion(section.blocks);
      if (region)
        for (const b of section.blocks.slice(
          region.startBlockIndex,
          region.endBlockIndex + 1,
        ))
          cacheIds.add(b.id);
      for (const b of section.blocks) order.set(b.id, order.size);
    }
    // Same-paragraph heading + marker ordering and field-bearing heading
    // projection need a separate Word-authored oracle. Do not deduplicate or
    // guess; refuse the entire refresh when either source overlaps.
    const markerIds = new Set(occurrences.map((e) => e.paragraphId));
    if (
      headings.some(
        (h) => markerIds.has(h.id) || cacheIds.has(h.id) || !order.has(h.id),
      ) ||
      markers.some((h) => cacheIds.has(h.id) || !order.has(h.id))
    )
      return undefined;
    return [...headings, ...markers].sort(
      (a, b) =>
        order.get(a.id)! - order.get(b.id)! ||
        (a.tc?.offset ?? 0) - (b.tc?.offset ?? 0),
    );
  }
  if (!options.styleMappings && !options.useOutline)
    return collectTocHeadings(state, options.endLevel).filter(
      (h) => h.level >= options.startLevel,
    );
  const resolveOutline = options.useOutline
    ? createTocOutlineResolver(state.document)
    : undefined;
  const styles = Object.values(state.document.styles ?? {});
  const normalize = (s: string): string => s.trim().toLowerCase();
  const mapped = new Map<string, number>();
  for (const { name, level } of options.styleMappings ?? []) {
    const key = normalize(name);
    const candidates = styles.filter(
      (s) => normalize(s.id) === key || normalize(s.name) === key,
    );
    if (candidates.length !== 1 || candidates[0]!.type !== "paragraph")
      return undefined;
    const id = candidates[0]!.id;
    if (mapped.has(id)) return undefined;
    mapped.set(id, level);
  }
  const cacheIds = new Set<string>();
  for (const section of getDocumentSections(state.document)) {
    const region = findQualifiedTocRegion(section.blocks);
    if (region)
      for (const b of section.blocks.slice(
        region.startBlockIndex,
        region.endBlockIndex + 1,
      ))
        cacheIds.add(b.id);
  }
  const headings: TocHeading[] = [];
  for (const p of bodyParagraphs(state)) {
    const id = p.style?.styleId;
    const custom = id === undefined ? undefined : mapped.get(id);
    // With the outline switch, the effective paragraph level (including
    // explicit body-text overrides) controls inclusion. Without it retain
    // the existing built-in Heading range semantics.
    const effective = resolveOutline
      ? resolveOutline(p)
      : options.customOnly
        ? null
        : getHeadingLevel(id);
    if (effective === undefined) return undefined;
    const outline =
      effective !== null &&
      effective >= options.startLevel &&
      effective <= options.endLevel
        ? effective
        : undefined;
    if (custom !== undefined && outline !== undefined && custom !== outline)
      return undefined;
    const level = custom ?? outline;
    if (level === undefined) continue;
    if (cacheIds.has(p.id)) return undefined;
    const text = getParagraphText(p).trim();
    if (text) headings.push({ id: p.id, level, text });
  }
  return headings;
}

function makeRun(partial: {
  text: string;
  fieldChar?: EditorFieldChar;
  fieldInstruction?: string;
}): EditorTextRun {
  const id = createEditorRun(partial.text).id;
  if (partial.fieldChar) {
    return {
      id,
      text: partial.text,
      kind: "fieldChar",
      fieldChar: partial.fieldChar,
    };
  }
  if (partial.fieldInstruction !== undefined) {
    return {
      id,
      text: partial.text,
      kind: "fieldInstruction",
      fieldInstruction: partial.fieldInstruction,
    };
  }
  return { id, text: partial.text, kind: "text" };
}

function makeParagraph(
  runs: EditorTextRun[],
  style?: EditorParagraphStyle,
): EditorParagraphNode {
  const paragraph = createEditorParagraph("");
  paragraph.runs = runs;
  if (style) paragraph.style = style;
  return paragraph;
}

/**
 * Build the paragraph that holds an entry: "<title>\t<page>", with a right tab
 * stop (dot leader) at the content's right edge so the page number aligns to
 * the margin with a dotted leader, indented by outline level.
 *
 * Entries inherit the Normal character style (plain, no bold/color), matching
 * Word's regenerated TOC1/TOC2/TOC3 look — levels are distinguished only by the
 * left indent.
 */
export function tocEntryText(
  heading: TocHeading,
  page: number | string | undefined,
): string {
  return heading.tc?.omitPageNumber
    ? heading.text
    : heading.text + "\t" + (page ?? "");
}

function buildEntryParagraph(
  heading: TocHeading,
  pageNumber: number | string | undefined,
  rightTabPositionPt: number,
): EditorParagraphNode {
  const run = makeRun({ text: tocEntryText(heading, pageNumber) });
  const style: EditorParagraphStyle = {
    ...(heading.tc?.omitPageNumber
      ? {}
      : {
          tabs: [
            {
              position: rightTabPositionPt,
              type: "right" as const,
              leader: "dot" as const,
            },
          ],
        }),
    spacingAfter: twipsToPx(40),
    indentLeft: twipsToPx((heading.level - 1) * 397),
  };
  return makeParagraph([run], style);
}

/** Content width (in points) of a section, where the right tab stop sits. */
function rightTabPositionForSection(section: EditorSection): number {
  const { width, margins } = section.pageSettings;
  const contentWidthPx = Math.max(0, width - margins.left - margins.right);
  return roundTo(contentWidthPx * PX_TO_PT, 2);
}

/** The field-start marker paragraph: begin + instruction + separate. */
function buildStartMarkerParagraph(maxLevel: number): EditorParagraphNode {
  return makeParagraph([
    makeRun({ text: "", fieldChar: { kind: "begin" } }),
    makeRun({ text: "", fieldInstruction: tocInstruction(maxLevel) }),
    makeRun({ text: "", fieldChar: { kind: "separate" } }),
  ]);
}

/** The field-end marker paragraph. */
function buildEndMarkerParagraph(): EditorParagraphNode {
  return makeParagraph([makeRun({ text: "", fieldChar: { kind: "end" } })]);
}

/** Build the full field block sequence: start marker, entries, end marker. */
function buildTocBlocks(
  headings: TocHeading[],
  resolvePage: TocPageNumberResolver,
  rightTabPositionPt: number,
  maxLevel: number,
): EditorParagraphNode[] {
  const entries = headings.map((heading): EditorParagraphNode => {
    const value = resolvePage(heading.id);
    return buildEntryParagraph(
      heading,
      value !== undefined && isValidTocPageLabel(value) ? value : undefined,
      rightTabPositionPt,
    );
  });
  return [
    buildStartMarkerParagraph(maxLevel),
    ...entries,
    buildEndMarkerParagraph(),
  ];
}

function replaceSectionBlocks(
  state: EditorState,
  sectionIndex: number,
  nextBlocks: EditorBlockNode[],
  selectionParagraph: EditorParagraphNode,
): EditorState {
  const sections = getDocumentSections(state.document);
  const section = sections[sectionIndex];
  if (!section) return state;
  const nextSections = [...sections];
  nextSections[sectionIndex] = { ...section, blocks: nextBlocks };
  return {
    ...state,
    document: { ...state.document, sections: nextSections },
    selection: withSelection(paragraphOffsetToPosition(selectionParagraph, 0)),
  };
}

/**
 * Insert a generated table of contents after the block holding the caret.
 * Operates on section blocks (not the flattened paragraph list) so it is safe
 * in documents containing tables.
 */
export function insertTableOfContents(
  state: EditorState,
  resolvePage: TocPageNumberResolver = (): undefined => undefined,
  maxLevel = DEFAULT_TOC_MAX_LEVEL,
): EditorState {
  const zone = getActiveZone(state);
  if (
    zone !== "main" ||
    !Number.isInteger(maxLevel) ||
    maxLevel < 1 ||
    maxLevel > 9
  )
    return state;

  const sectionIndex = getActiveSectionIndex(state);
  const sections = getDocumentSections(state.document);
  const section = sections[sectionIndex];
  if (!section) return state;

  const headings = collectQualifiedTocHeadings(
    state,
    {
      startLevel: 1,
      endLevel: maxLevel,
      hyperlinks: true,
      hideWebNumbers: true,
      useOutline: true,
    },
    maxLevel,
  );
  if (!headings) return state;
  const tocBlocks = buildTocBlocks(
    headings,
    resolvePage,
    rightTabPositionForSection(section),
    maxLevel,
  );

  const focus = clampPosition(state, state.selection.focus);
  const blockIndex = section.blocks.findIndex((block): boolean => {
    if (block.id === focus.paragraphId) return true;
    if (block.type === "paragraph") return false;
    return getBlockParagraphs(block).some(
      (p): boolean => p.id === focus.paragraphId,
    );
  });
  const insertAt = blockIndex === -1 ? section.blocks.length : blockIndex + 1;

  const nextBlocks = [
    ...section.blocks.slice(0, insertAt),
    ...tocBlocks,
    ...section.blocks.slice(insertAt),
  ];
  return replaceSectionBlocks(state, sectionIndex, nextBlocks, tocBlocks[0]!);
}

/** Only complete, recognized TOC fields may be regenerated. */
const findTocRegion = findQualifiedTocRegion;

/**
 * Regenerate the entries of an existing TOC field from the current headings,
 * preserving the field's begin/instruction/separate and end markers. Returns
 * the unchanged state when no TOC field is present.
 */
export function updateTableOfContents(
  state: EditorState,
  resolvePage: TocPageNumberResolver = (): undefined => undefined,
  maxLevel = 9,
): EditorState {
  if (
    getActiveZone(state) !== "main" ||
    !Number.isInteger(maxLevel) ||
    maxLevel < 1 ||
    maxLevel > 9
  )
    return state;
  const sectionIndex = getActiveSectionIndex(state);
  const sections = getDocumentSections(state.document);
  const section = sections[sectionIndex];
  if (!section) return state;

  const region = findTocRegion(section.blocks);
  if (!region || maxLevel < region.endLevel) return state;

  const headings = collectQualifiedTocHeadings(state, region, maxLevel);
  if (!headings) return state;
  const byId = new Map(bodyParagraphs(state).map((p) => [p.id, p]));
  if (
    headings.some((h) => {
      const p = byId.get(h.id);
      if (h.tc) return !p;
      return (
        !p ||
        p.sdtWrappers?.length ||
        p.numberingRevision ||
        p.dropCap ||
        p.runs.some(
          (r) =>
            r.kind !== "text" ||
            r.revision ||
            r.revisionRangeMarker ||
            r.sdtWrappers?.length ||
            r.styles?.hidden ||
            r.styles?.rtl,
        ) ||
        h.text.length > 4096 ||
        /[\r\n\t]/.test(h.text)
      );
    })
  )
    return state;
  const prior = section.blocks.slice(
    region.startBlockIndex + 1,
    region.endBlockIndex,
  );
  const pageValues = headings.map((h) =>
    h.tc?.omitPageNumber ? "" : resolvePage(h.id, h.tc),
  );
  if (
    pageValues.some((n, i) =>
      headings[i]!.tc?.omitPageNumber
        ? false
        : (n !== undefined && !isValidTocPageLabel(n)) ||
          (n === undefined && (!!headings[i]!.tc || !!region.tcMixedRange)),
    )
  )
    return state;
  // Do not erase printed labels from a source TOC when no certified
  // pagination value was supplied for a heading.
  if (
    pageValues.some((n) => n === undefined) &&
    prior.some(
      (p) => p.type === "paragraph" && /\t\S/.test(getParagraphText(p)),
    )
  )
    return state;
  const entries = headings.map((heading, i): EditorParagraphNode =>
    buildEntryParagraph(
      heading,
      pageValues[i],
      rightTabPositionForSection(section),
    ),
  );

  if (
    prior.length === entries.length &&
    prior.every(
      (p, i) =>
        p.type === "paragraph" &&
        getParagraphText(p) === getParagraphText(entries[i]!),
    )
  )
    return state;
  // Until linked-cache regeneration is qualified, never discard an existing
  // hyperlink by replacing its entry with a newly generated plain run.
  if (
    prior.some(
      (p) => p.type === "paragraph" && p.runs.some((r) => r.styles?.link),
    )
  )
    return state;
  if (region.tcIdentifier !== undefined) {
    const ids = new Set(prior.map((p) => p.id));
    if (
      state.trackChangesEnabled ||
      ids.has(state.selection.anchor.paragraphId) ||
      ids.has(state.selection.focus.paragraphId) ||
      [
        ...Object.values(state.document.bookmarks?.items ?? {}),
        ...Object.values(state.document.comments?.items ?? {}),
      ].some((a) => [a.start, a.end].some((p) => p && ids.has(p.paragraphId)))
    )
      return state;
  }
  const nextBlocks = [
    ...section.blocks.slice(0, region.startBlockIndex + 1),
    ...entries,
    ...section.blocks.slice(region.endBlockIndex),
  ];
  const selectionParagraph =
    entries[0] ??
    (section.blocks[region.startBlockIndex] as EditorParagraphNode);
  return replaceSectionBlocks(
    state,
    sectionIndex,
    nextBlocks,
    selectionParagraph,
  );
}

/** Update a qualified TOC from a known completed layout snapshot. This is
 * intentionally not automatic convergence; callers must remeasure if pages
 * shift after regeneration. Missing page facts are kept blank. */
export function updateTableOfContentsFromLayout(
  state: EditorState,
  layout: EditorLayoutDocument,
  maxLevel = 9,
): EditorState {
  return updateTableOfContents(
    state,
    createTocPageNumberResolver(state.document, layout),
    maxLevel,
  );
}

/** Whether a TOC field exists in the active section (for menu enablement). */
export function hasTableOfContents(state: EditorState): boolean {
  if (getActiveZone(state) !== "main") return false;
  const section = getDocumentSections(state.document)[
    getActiveSectionIndex(state)
  ];
  return section ? findTocRegion(section.blocks) !== undefined : false;
}
