import type {
  EditorBlockNode,
  EditorDocument,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorState,
} from "@/core/model.js";
import {
  getActiveSectionIndex,
  getActiveZone,
  getDocumentSections,
  getParagraphText,
} from "@/core/model.js";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";
import { parseFieldInstruction } from "@/ooxml/word/fieldInstruction.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { buildFieldStoryGraph } from "./fieldStoryGraph.js";
import {
  formatBibliography,
  parseBibliographyInstruction,
  type BibliographyFieldSettings,
} from "./bibliographyFormat.js";
import { scanBibliographyCitations } from "./bibliographyFields.js";

export interface BibliographyRegion {
  start: number;
  end: number;
  raw: string;
  settings: BibliographyFieldSettings;
}
const MAX_PASSES = 6;
const MAX_ENTRIES = 2048;
const BIBLIOGRAPHY_PARAGRAPH_STYLE = "Bibliography";

const safeParagraph = (p: EditorParagraphNode): boolean =>
  !p.sdtWrappers?.length &&
  !p.list &&
  !p.numberingRevision &&
  !p.dropCap &&
  !p.style?.propertyRevision &&
  p.runs.every(
    (r) =>
      !r.revision &&
      !r.revisionRangeMarker &&
      !r.sdtWrappers?.length &&
      !r.styles?.propertyRevision &&
      !r.styles?.hidden &&
      !r.styles?.rtl &&
      !r.styles?.link,
  );

function hasOnlyDefinedKeys(
  style: object | undefined,
  allowed: readonly string[],
): boolean {
  return Object.entries(style ?? {}).every(
    ([key, value]) => value === undefined || allowed.includes(key),
  );
}

function simpleEntry(p: EditorParagraphNode): boolean {
  return (
    safeParagraph(p) &&
    hasOnlyDefinedKeys(p.style, ["styleId"]) &&
    (p.style?.styleId === undefined ||
      p.style.styleId === BIBLIOGRAPHY_PARAGRAPH_STYLE) &&
    p.runs.every(
      (r) =>
        r.kind === "text" &&
        !r.styles &&
        !/[\r\n\t]/.test(r.text) &&
        r.text.length <= 32768,
    ) &&
    getParagraphText(p).length > 0
  );
}

/** Find one complete top-level BIBLIOGRAPHY field spanning marker paragraphs
 * with plain-text cache entries between them. */
export function findQualifiedBibliographyRegion(
  blocks: readonly EditorBlockNode[],
): BibliographyRegion | undefined {
  if (blocks.some((b) => b.type !== "paragraph")) return undefined;
  const paragraphs = blocks as readonly EditorParagraphNode[];
  const graph = buildFieldStoryGraph(paragraphs);
  if (graph.diagnostics.length) return undefined;
  const fields = graph.spans.filter((span) => {
    const raw = span.code
      .map((p) => (p.kind === "instruction" ? p.raw : ""))
      .join("");
    return (
      parseFieldInstruction(raw).command === "BIBLIOGRAPHY" ||
      /^\s*BIBLIOGRAPHY(?=\s|\\|"|$)/i.test(raw)
    );
  });
  if (fields.length !== 1) return undefined;
  const span = fields[0]!;
  const raw = span.code
    .map((p) => (p.kind === "instruction" ? p.raw : ""))
    .join("");
  const settings = parseBibliographyInstruction(raw);
  if (
    !settings ||
    span.parentIndex !== null ||
    !span.separator ||
    !span.end ||
    span.beginMarker.fieldLock ||
    span.beginMarker.dirty ||
    span.code.some((p) => p.kind !== "instruction") ||
    span.begin.paragraphIndex !== span.separator.paragraphIndex ||
    span.begin.paragraphIndex >= span.end.paragraphIndex
  )
    return undefined;
  const start = span.begin.paragraphIndex,
    end = span.end.paragraphIndex;
  const head = paragraphs[start]!,
    tail = paragraphs[end]!;
  const headBegin = head.runs[0],
    headSeparate = head.runs.at(-1),
    tailEnd = tail.runs[0];
  if (
    !safeParagraph(head) ||
    !safeParagraph(tail) ||
    span.begin.runIndex !== 0 ||
    span.separator.runIndex !== head.runs.length - 1 ||
    span.end.runIndex !== 0 ||
    tail.runs.length !== 1 ||
    headBegin?.kind !== "fieldChar" ||
    headBegin.fieldChar.kind !== "begin" ||
    headSeparate?.kind !== "fieldChar" ||
    headSeparate.fieldChar.kind !== "separate" ||
    !head.runs.slice(1, -1).every((r) => r.kind === "fieldInstruction") ||
    tailEnd?.kind !== "fieldChar" ||
    tailEnd.fieldChar.kind !== "end" ||
    tailEnd.text.length !== 0
  )
    return undefined;
  const entries = paragraphs.slice(start + 1, end);
  if (
    !entries.every(simpleEntry) ||
    span.result.some(
      (p) =>
        p.kind !== "run" ||
        p.point.paragraphIndex <= start ||
        p.point.paragraphIndex >= end,
    ) ||
    span.result.length !== entries.reduce((n, p) => n + p.runs.length, 0)
  )
    return undefined;
  return { start, end, raw, settings };
}

function hasCacheAnchors(
  state: EditorState,
  cacheIds: Set<string>,
  startId: string,
  endId: string,
): boolean {
  if (
    cacheIds.has(state.selection.anchor.paragraphId) ||
    cacheIds.has(state.selection.focus.paragraphId)
  )
    return true;
  const order = new Map<string, number>();
  for (const section of getDocumentSections(state.document))
    for (const b of section.blocks) order.set(b.id, order.size);
  const min = order.get(startId),
    max = order.get(endId);
  if (min === undefined || max === undefined) return true;
  for (const range of [
    ...Object.values(state.document.bookmarks?.items ?? {}),
    ...Object.values(state.document.comments?.items ?? {}),
  ]) {
    const a = range.start ? order.get(range.start.paragraphId) : undefined,
      b = range.end ? order.get(range.end.paragraphId) : undefined;
    if (a === undefined || b === undefined || a > b || (a <= max && b >= min))
      return true;
  }
  return false;
}

function makeEntry(text: string): EditorParagraphNode {
  const paragraph = createEditorParagraphFromRuns([{ text }]);
  paragraph.style = { styleId: BIBLIOGRAPHY_PARAGRAPH_STYLE };
  return paragraph;
}

function matchesEntry(p: EditorBlockNode, text: string): boolean {
  return (
    p.type === "paragraph" &&
    (p.style?.styleId ?? undefined) === BIBLIOGRAPHY_PARAGRAPH_STYLE &&
    getParagraphText(p) === text
  );
}

export interface BibliographyRefreshResult {
  state: EditorState;
  status:
    "updated" | "unchanged" | "unsupported" | "unresolved" | "nonconvergent";
  passes: number;
  updatedEntries: number;
  layout?: EditorLayoutDocument;
}

/** Bounded, transactional BIBLIOGRAPHY cache regeneration. Every refusal
 * returns the original state; the caller publishes only a fixed point. */
export function refreshBibliographyConvergently(
  original: EditorState,
  paginate: (
    document: EditorDocument,
  ) => EditorLayoutDocument = projectDocumentLayout,
  maxPasses = MAX_PASSES,
): BibliographyRefreshResult {
  let initialLayout: EditorLayoutDocument | undefined;
  const fail = (
    status: BibliographyRefreshResult["status"],
    passes: number,
  ): BibliographyRefreshResult => ({
    state: original,
    status,
    passes,
    updatedEntries: 0,
    layout: initialLayout,
  });
  if (
    getActiveZone(original) !== "main" ||
    original.trackChangesEnabled ||
    !Number.isSafeInteger(maxPasses) ||
    maxPasses < 1 ||
    maxPasses > MAX_PASSES
  )
    return fail("unsupported", 0);
  const sectionIndex = getActiveSectionIndex(original);
  const section = getDocumentSections(original.document)[sectionIndex];
  if (!section) return fail("unsupported", 0);
  const region = findQualifiedBibliographyRegion(section.blocks);
  if (!region) return fail("unsupported", 0);
  const beginId = section.blocks[region.start]!.id,
    endId = section.blocks[region.end]!.id;
  const cacheIds = new Set(
    section.blocks.slice(region.start + 1, region.end).map((b) => b.id),
  );
  if (hasCacheAnchors(original, cacheIds, beginId, endId))
    return fail("unsupported", 0);
  const sources = original.document.bibliographySources;
  if (!sources || sources.order.length === 0) return fail("unresolved", 0);
  let current = original;
  const seen = new Set<string>();
  const limit = Math.min(maxPasses, MAX_PASSES);
  for (let pass = 1; pass <= limit; pass++) {
    let layout: EditorLayoutDocument;
    try {
      layout = paginate(current.document);
    } catch {
      return fail("unsupported", pass);
    }
    initialLayout ??= layout;
    const sections = getDocumentSections(current.document),
      activeSection = sections[sectionIndex];
    const active =
      activeSection && findQualifiedBibliographyRegion(activeSection.blocks);
    if (
      !activeSection ||
      !active ||
      active.raw !== region.raw ||
      activeSection.blocks[active.start]!.id !== beginId ||
      activeSection.blocks[active.end]!.id !== endId
    )
      return fail("unsupported", pass);
    const scan = scanBibliographyCitations(current.document);
    const formatted = formatBibliography(sources, {
      locale: active.settings.locale,
      tag: active.settings.tag,
      citedTags: scan.citedTags.length ? scan.citedTags : undefined,
    });
    if (
      !formatted ||
      formatted.entries.length === 0 ||
      formatted.entries.length > MAX_ENTRIES ||
      formatted.entries.some(
        (entry) =>
          !entry.text.trim() ||
          /[\r\n\t]/.test(entry.text) ||
          entry.text.length > 32768,
      )
    )
      return fail("unresolved", pass);
    const lines = formatted.entries.map((entry) => entry.text);
    const cache = activeSection.blocks.slice(active.start + 1, active.end);
    if (
      cache.length === lines.length &&
      cache.every((p, i) => matchesEntry(p, lines[i]!))
    ) {
      return {
        state: current,
        status: current === original ? "unchanged" : "updated",
        passes: pass,
        updatedEntries: current === original ? 0 : lines.length,
        layout,
      };
    }
    const signature = JSON.stringify([
      lines,
      layout.pages.map((p) => [p.index, p.sectionIndex]),
    ]);
    if (seen.has(signature)) return fail("nonconvergent", pass);
    seen.add(signature);
    const blocks = [
      ...activeSection.blocks.slice(0, active.start + 1),
      ...lines.map(makeEntry),
      ...activeSection.blocks.slice(active.end),
    ];
    current = {
      ...current,
      document: {
        ...current.document,
        sections: sections.map((s, i) =>
          i === sectionIndex ? { ...s, blocks } : s,
        ),
      },
      selection: original.selection,
    };
  }
  return fail("nonconvergent", maxPasses);
}
