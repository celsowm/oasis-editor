import type {
  EditorDocument,
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorPosition,
  EditorState,
} from "@/core/model.js";
import {
  getActiveZone,
  getBlockParagraphs,
  getDocumentSections,
} from "@/core/model.js";
import { collectBodyFieldParagraphs } from "@/core/document/bodyFieldParagraphs.js";
import { replaceParagraphsInBlocks } from "@/core/document/blockReplacement.js";
import {
  continuousSectionsContinueNumbering,
  createDocumentFieldContext,
} from "@/core/document/fieldDocumentContext.js";
import { createStyleRefIndex } from "@/core/document/styleReference.js";
import {
  resolveBodySequences,
  sequenceOccurrenceKey,
} from "@/core/document/sequenceFields.js";
import {
  evaluateField,
  type TemporalFieldContext,
} from "@/core/document/fieldEvaluation.js";
import {
  indexFieldStory,
  isPlainFieldRun,
  type FieldProjectionCandidate,
} from "./fieldResultProjection.js";
import { projectDocumentLayout } from "./documentLayout.js";

export type BodyFieldRefreshScope = "all" | "selection";
const MAX_PASSES = 6;
const MAX_RESULT_LENGTH = 65536;
type Paginate = (document: EditorDocument) => EditorLayoutDocument;
interface RunEdit {
  runIndex: number;
  runId: string;
  start: number;
  end: number;
  text: string;
  link?: string;
  linkTooltip?: string;
}
interface ParagraphEdit {
  edits: RunEdit[];
}
interface Anchor {
  paragraphId: string;
  offset: number;
}
interface RangeItem {
  start?: Anchor;
  end?: Anchor;
}
interface RangeRegistry {
  items: Record<string, RangeItem>;
  order: string[];
}

export interface BodyFieldRefreshResult {
  state: EditorState;
  layout: EditorLayoutDocument;
  status: "updated" | "unchanged" | "unsupported" | "nonconvergent";
  passes: number;
  updatedFields: number;
}
const defaultPaginate: Paginate = (document) =>
  projectDocumentLayout(document, undefined, undefined, undefined, {
    cachedBodyPageFields: true,
  });

function mapAnchor<A extends Anchor>(
  anchor: A,
  edits: Map<string, ParagraphEdit>,
): A {
  const change = edits.get(anchor.paragraphId);
  if (!change) return anchor;
  let delta = 0;
  for (const edit of change.edits) {
    if (anchor.offset <= edit.start) break;
    if (anchor.offset < edit.end)
      throw Error("interior anchor must be rejected before mapping");
    delta += edit.text.length - (edit.end - edit.start);
  }
  return delta ? { ...anchor, offset: anchor.offset + delta } : anchor;
}
function mapRegistry<R extends RangeRegistry>(
  registry: R | undefined,
  edits: Map<string, ParagraphEdit>,
): R | undefined {
  if (!registry) return registry;
  let changed = false;
  const items = { ...registry.items };
  for (const [id, item] of Object.entries(items)) {
    const start = item.start ? mapAnchor(item.start, edits) : undefined;
    const end = item.end ? mapAnchor(item.end, edits) : undefined;
    if (start !== item.start || end !== item.end) {
      items[id] = { ...item, start, end };
      changed = true;
    }
  }
  return changed ? { ...registry, items } : registry;
}
function mapPosition(
  position: EditorPosition,
  edits: Map<string, ParagraphEdit>,
  scope: BodyFieldRefreshScope,
): EditorPosition {
  const change = edits.get(position.paragraphId);
  const edit = change?.edits.find((e) => e.runId === position.runId);
  if (!edit) return position;
  // Positions at the run's end follow the new end; interior positions were
  // rejected. Adjacent positions keep stable run ids and local offsets.
  const offset =
    position.offset === edit.end - edit.start
      ? edit.text.length
      : scope === "selection"
        ? Math.min(position.offset, edit.text.length)
        : position.offset;
  return offset === position.offset ? position : { ...position, offset };
}
function safeParagraph(p: EditorParagraphNode): boolean {
  return (
    !p.list &&
    !p.dropCap &&
    !p.sdtWrappers?.length &&
    !p.numberingRevision &&
    !p.style?.bidi &&
    (!p.style?.textDirection || p.style.textDirection === "lrTb") &&
    p.runs.every(isPlainFieldRun) &&
    new Set(p.runs.map((r) => r.id)).size === p.runs.length
  );
}
function collectAnchors(state: EditorState): Map<string, number[]> {
  const result = new Map<string, number[]>();
  for (const registry of [state.document.bookmarks, state.document.comments]) {
    for (const item of Object.values(registry?.items ?? {})) {
      for (const anchor of [item.start, item.end]) {
        if (!anchor) continue;
        const offsets = result.get(anchor.paragraphId) ?? [];
        offsets.push(anchor.offset);
        result.set(anchor.paragraphId, offsets);
      }
    }
  }
  return result;
}

/** Freeze the scope to stable run identities before the first pagination.
 * Validate raw positions: a stale selection must not be clamped to unrelated
 * fields. Noncollapsed ranges use half-open intersection; a collapsed caret
 * selects the result run only, not an adjacent field at an ambiguous seam. */
function selectedCandidates(
  state: EditorState,
  paragraphs: EditorParagraphNode[],
  candidates: Map<string, FieldProjectionCandidate[]>,
): Map<string, FieldProjectionCandidate[]> {
  const point = (
    pos: EditorPosition,
  ):
    | {
        index: number;
        runIndex: number;
        offset: number;
        affinity: "before-markers" | "after-markers" | undefined;
      }
    | undefined => {
    const index = paragraphs.findIndex((p) => p.id === pos.paragraphId);
    if (index < 0) return undefined;
    const p = paragraphs[index]!;
    const runIndex = p.runs.findIndex((r) => r.id === pos.runId);
    if (
      runIndex < 0 ||
      !Number.isInteger(pos.offset) ||
      pos.offset < 0 ||
      pos.offset > p.runs[runIndex]!.text.length
    )
      return undefined;
    return {
      index,
      runIndex,
      offset:
        p.runs.slice(0, runIndex).reduce((n, r) => n + r.text.length, 0) +
        pos.offset,
      affinity: pos.fieldBoundaryAffinity,
    };
  };
  const a = point(state.selection.anchor),
    b = point(state.selection.focus);
  const selected = new Map<string, FieldProjectionCandidate[]>();
  if (!a || !b) return selected;
  const [lo, hi] =
    a.index < b.index || (a.index === b.index && a.offset <= b.offset)
      ? [a, b]
      : [b, a];
  const collapsed = lo.index === hi.index && lo.offset === hi.offset;
  if (collapsed && (a.runIndex !== b.runIndex || a.affinity !== b.affinity))
    return selected;
  for (let i = lo.index; i <= hi.index; i++) {
    const p = paragraphs[i]!;
    const group = candidates.get(p.id);
    if (!group) continue;
    let cursor = 0;
    const offsets = p.runs.map((r) => {
      const start = cursor;
      cursor += r.text.length;
      return start;
    });
    const matched = group.filter((c) => {
      const start = offsets[c.runIndex]!,
        end = start + p.runs[c.runIndex]!.text.length;
      if (start === end) return false;
      if (collapsed) {
        if (
          (lo.affinity === "before-markers" && lo.offset === start) ||
          (lo.affinity === "after-markers" && lo.offset === end)
        )
          return false;
        return (
          (lo.offset > start && lo.offset < end) ||
          (lo.runIndex === c.runIndex && lo.offset >= start && lo.offset <= end)
        );
      }
      return (
        start < (i === hi.index ? hi.offset : cursor) &&
        end > (i === lo.index ? lo.offset : 0)
      );
    });
    if (matched.length) selected.set(p.id, matched);
  }
  return selected;
}

/** A dry, all-or-nothing cache refresh. Each pass measures the changed model,
 * then reevaluates against its new physical pages; only a fixed point is
 * returned. The original state is returned on cycles, exhausted passes or
 * loss of a previously qualified field. No editor/history/UI side effects.
 * Repeated header/footer fields cannot have one universal PAGE result and
 * are excluded from this transaction. */
export function refreshBodyFieldCaches(
  original: EditorState,
  paginate: Paginate = defaultPaginate,
  scope: BodyFieldRefreshScope = "all",
  temporal?: Readonly<TemporalFieldContext>,
): BodyFieldRefreshResult {
  const temporalSnapshot =
    temporal || original.document.coreTimestamps
      ? { ...original.document.coreTimestamps, ...temporal }
      : undefined;
  const originalLayout = paginate(original.document);
  const fallback = (
    status: BodyFieldRefreshResult["status"],
    passes: number,
  ): BodyFieldRefreshResult => ({
    state: original,
    layout: originalLayout,
    status,
    passes,
    updatedFields: 0,
  });
  const sections = getDocumentSections(original.document);
  const body = collectBodyFieldParagraphs(original.document);
  const hasContinuousSection = sections.some(
    (s, i) => i > 0 && s.breakType === "continuous",
  );
  const continuousNumbering = continuousSectionsContinueNumbering(sections);
  const continuousNumberingIsDecimal = sections.every(
    (s) => !s.pageNumbering?.format || s.pageNumbering.format === "decimal",
  );
  if (
    original.trackChangesEnabled ||
    getActiveZone(original) !== "main" ||
    sections.some(
      (s, i) =>
        i > 0 &&
        !!s.breakType &&
        ![
          "nextPage",
          "evenPage",
          "oddPage",
          "nextColumn",
          ...(continuousNumbering ? ["continuous"] : []),
        ].includes(s.breakType),
    ) ||
    new Set(body.map(({ paragraph }) => paragraph.id)).size !== body.length
  )
    return fallback("unsupported", 0);
  let candidates = new Map<string, FieldProjectionCandidate[]>();
  const stories = new Map<number, EditorParagraphNode[]>();
  for (const { scope: owner, paragraph } of body) {
    const story = stories.get(owner) ?? [];
    story.push(paragraph);
    stories.set(owner, story);
  }
  for (const story of stories.values()) indexFieldStory(story, candidates);
  if (scope === "selection")
    candidates = selectedCandidates(
      original,
      body.map(({ paragraph }) => paragraph),
      candidates,
    );
  if (!candidates.size) return fallback("unchanged", 0);
  const sequenceValues = resolveBodySequences(original.document);
  let state = original,
    layout = originalLayout;
  const touched = new Set<string>();
  const signatures = new Set<string>();
  for (let pass = 1; pass <= MAX_PASSES; pass++) {
    const context = createDocumentFieldContext(state.document, layout);
    const styleRefs = createStyleRefIndex(state.document, layout, context);
    const currentSections = getDocumentSections(state.document);
    const anchors = collectAnchors(state);
    const edits = new Map<string, ParagraphEdit>();
    const qualified = new Set<string>();
    const signature: string[] = [];
    for (const section of currentSections) {
      for (const p of section.blocks.flatMap(getBlockParagraphs)) {
        const group = candidates.get(p.id);
        if (!group || !safeParagraph(p)) continue;
        const pageIndex = context.wholeParagraphPage(p.id);
        if (pageIndex === undefined) continue;
        const fieldContext = context.forPage(pageIndex);
        const offsets: number[] = [];
        let offset = 0;
        for (const run of p.runs) {
          offsets.push(offset);
          offset += run.text.length;
        }
        for (const { runIndex, field } of group) {
          const run = p.runs[runIndex]!;
          const key = JSON.stringify([p.id, runIndex]);
          signature.push(
            JSON.stringify([key, run.text, run.styles?.link ?? "", pageIndex]),
          );
          if (
            hasContinuousSection &&
            field.type !== "PAGE" &&
            field.type !== "NUMPAGES" &&
            field.type !== "PAGEREF"
          )
            continue;
          if (
            hasContinuousSection &&
            !continuousNumberingIsDecimal &&
            (field.type === "PAGE" ||
              field.type === "NUMPAGES" ||
              field.type === "PAGEREF")
          )
            continue;
          const language = run.styles?.language?.value?.toLowerCase();
          const locale =
            language === "pt-br"
              ? "pt-BR"
              : language?.startsWith("en")
                ? "en-US"
                : temporalSnapshot?.locale;
          const result = evaluateField(
            field,
            {
              ...fieldContext,
              styleRefText: (name, last, output) =>
                styleRefs.forBody(p.id, name, last, {
                  output,
                  offset: offsets[runIndex],
                  locale: locale === "pt-BR" ? "pt-BR" : "en-US",
                }),
              sequenceValue: sequenceValues.get(
                sequenceOccurrenceKey(p.id, runIndex),
              ),
              documentVariables: state.document.documentVariables,
              documentProperties: state.document.documentProperties,
              temporal: temporalSnapshot
                ? { ...temporalSnapshot, locale }
                : undefined,
            },
            run.text,
          );
          const start = offsets[runIndex]!,
            end = start + run.text.length;
          if (
            result.status !== "resolved" ||
            !result.text.length ||
            result.text.length > MAX_RESULT_LENGTH ||
            !run.text.length ||
            /[\r\n\t]/.test(result.text) ||
            Array.from(result.text).length !== result.text.length
          )
            continue;
          const resolvedLink =
            "link" in result && typeof result.link === "string"
              ? result.link
              : undefined;
          const linkChanged =
            resolvedLink !== undefined && run.styles?.link !== resolvedLink;
          if (
            (result.text !== run.text || linkChanged) &&
            ((anchors.get(p.id) ?? []).some(
              (o) =>
                !Number.isInteger(o) ||
                o < 0 ||
                o > offset ||
                (o > start && o < end),
            ) ||
              (scope === "all" &&
                [state.selection.anchor, state.selection.focus].some(
                  (pos) =>
                    pos.paragraphId === p.id &&
                    pos.runId === run.id &&
                    pos.offset !== 0 &&
                    pos.offset !== run.text.length,
                )))
          )
            continue;
          qualified.add(key);
          if (result.text === run.text && !linkChanged) continue;
          const entry = edits.get(p.id) ?? { edits: [] };
          entry.edits.push({
            runIndex,
            runId: run.id,
            start,
            end,
            text: result.text,
            ...(resolvedLink ? { link: resolvedLink } : {}),
            ...("linkTooltip" in result &&
            typeof result.linkTooltip === "string"
              ? { linkTooltip: result.linkTooltip }
              : {}),
          });
          edits.set(p.id, entry);
          touched.add(key);
        }
      }
    }
    if ([...touched].some((key) => !qualified.has(key)))
      return fallback("nonconvergent", pass);
    if (!edits.size)
      return {
        state,
        layout,
        status: state === original ? "unchanged" : "updated",
        passes: pass,
        updatedFields: touched.size,
      };
    const sig = JSON.stringify([layout.pages.length, signature]);
    if (signatures.has(sig)) return fallback("nonconvergent", pass);
    signatures.add(sig);
    for (const entry of edits.values())
      entry.edits.sort((a, b) => a.start - b.start);
    const updateParagraph = (p: EditorParagraphNode): EditorParagraphNode => {
      const change = edits.get(p.id);
      if (!change) return p;
      const byRun = new Map(change.edits.map((e) => [e.runIndex, e]));
      return {
        ...p,
        runs: p.runs.map((run, i) => {
          const edit = byRun.get(i);
          if (!edit) return run;
          return {
            ...run,
            text: edit.text,
            ...(edit.link
              ? {
                  styles: {
                    ...run.styles,
                    link: edit.link,
                    ...(edit.linkTooltip !== undefined
                      ? { linkTooltip: edit.linkTooltip }
                      : {}),
                  },
                }
              : {}),
          };
        }),
      };
    };
    const document: EditorDocument = {
      ...state.document,
      sections: currentSections.map((section) => ({
        ...section,
        blocks: replaceParagraphsInBlocks(
          section.blocks,
          section.blocks.flatMap(getBlockParagraphs).map(updateParagraph),
        ),
      })),
      bookmarks: mapRegistry(state.document.bookmarks, edits),
      comments: mapRegistry(state.document.comments, edits),
    };
    state = {
      ...state,
      document,
      selection: {
        anchor: mapPosition(state.selection.anchor, edits, scope),
        focus: mapPosition(state.selection.focus, edits, scope),
      },
    };
    layout = paginate(document);
  }
  return fallback("nonconvergent", MAX_PASSES);
}
