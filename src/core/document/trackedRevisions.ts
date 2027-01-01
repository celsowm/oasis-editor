import type {
  EditorBlockNode,
  EditorDocument,
  EditorParagraphMark,
  EditorParagraphNode,
  EditorSection,
  EditorTextRun,
} from "@/core/model.js";
import { getDocumentSectionsCanonical } from "@/core/model.js";
import {
  cloneEndnotes,
  cloneFootnotes,
  cloneSection,
} from "@/core/cloneState.js";
import {
  matchesRevision,
  markMatched,
  markResolved,
  pushIssue,
  type EditorTrackedRevisionAction,
  type EditorTrackedRevisionView,
  type EditorTrackedRevisionResolutionResult,
  type ResolutionContext,
  type ParagraphOffsetSegment,
} from "./trackedRevisionContext.js";
import {
  collectParagraphsDeep,
  transformAnchors,
} from "./trackedRevisionAnchors.js";
import {
  resolveTextStyle,
  resolveParagraphStyle,
} from "./trackedRevisionStyles.js";
import { transformTable } from "./trackedRevisionTables.js";

export type {
  EditorTrackedRevisionAction,
  EditorTrackedRevisionView,
  EditorTrackedRevisionResolutionResult,
  EditorTrackedRevisionIssue,
  EditorTrackedRevisionIssueKind,
} from "./trackedRevisionContext.js";

function shouldKeepRun(
  run: EditorTextRun,
  context: ResolutionContext,
): boolean {
  const revision = run.revision;
  if (!revision || !matchesRevision(context, revision.id)) return true;
  markResolved(context, revision.id);
  return context.action === "accept"
    ? revision.type === "insert"
    : revision.type === "delete";
}

function resolveRun(
  run: EditorTextRun,
  path: string,
  context: ResolutionContext,
): EditorTextRun | null {
  if (
    run.revisionRangeMarker &&
    matchesRevision(context, run.revisionRangeMarker.id)
  ) {
    markResolved(context, run.revisionRangeMarker.id);
    return null;
  }

  if (!shouldKeepRun(run, context)) return null;

  let next = run;
  if (run.revision && matchesRevision(context, run.revision.id)) {
    next = { ...next, revision: undefined };
  }

  const styles = resolveTextStyle(next.styles, context);
  if (styles !== next.styles) {
    next = { ...next, styles };
  }

  if (next.kind === "textBox") {
    const blocks = transformBlocks(
      next.textBox.blocks,
      `${path}.textBox.blocks`,
      context,
    );
    if (blocks !== next.textBox.blocks) {
      next = {
        ...next,
        textBox: { ...next.textBox, blocks },
      };
    }
  }

  return next;
}

function resolveParagraphMark(
  mark: EditorParagraphMark | undefined,
  context: ResolutionContext,
): { mark?: EditorParagraphMark; removeBreak: boolean } {
  if (!mark) return { removeBreak: false };
  let next: EditorParagraphMark | undefined = mark;
  let removeBreak = false;
  const revision = next.revision;
  if (revision && matchesRevision(context, revision.id)) {
    markResolved(context, revision.id);
    removeBreak =
      context.action === "accept"
        ? revision.type === "delete"
        : revision.type === "insert";
    const { revision: _revision, ...rest } = next;
    next = Object.keys(rest).length > 0 ? rest : undefined;
  }
  if (next?.style) {
    const style = resolveTextStyle(next.style, context);
    if (style !== next.style) {
      if (style) {
        next = { ...next, style };
      } else {
        const { style: _style, ...rest } = next;
        next = Object.keys(rest).length > 0 ? rest : undefined;
      }
    }
  }
  return { mark: next, removeBreak };
}

interface ParagraphTransformResult {
  paragraph: EditorParagraphNode;
  removeBreak: boolean;
}

function transformParagraph(
  paragraph: EditorParagraphNode,
  path: string,
  context: ResolutionContext,
): ParagraphTransformResult {
  const nextRuns: EditorTextRun[] = [];
  const segments: ParagraphOffsetSegment[] = [];
  let oldCursor = 0;
  let newCursor = 0;

  for (let index = 0; index < paragraph.runs.length; index += 1) {
    const run = paragraph.runs[index]!;
    const nextRun = resolveRun(run, `${path}.runs[${index}]`, context);
    if (!nextRun && run.kind === "textBox") {
      for (const nested of collectParagraphsDeep(run.textBox.blocks)) {
        if (!context.paragraphRelocations.has(nested.id)) {
          context.paragraphRelocations.set(nested.id, {
            paragraphId: paragraph.id,
            offset: newCursor,
          });
        }
      }
    }
    const length = run.text.length;
    segments.push({
      oldStart: oldCursor,
      oldEnd: oldCursor + length,
      newStart: newCursor,
      kept: nextRun !== null,
    });
    oldCursor += length;
    if (nextRun) {
      nextRuns.push(nextRun);
      newCursor += nextRun.text.length;
    }
  }

  if (oldCursor !== newCursor) {
    context.paragraphOffsetTransforms.set(paragraph.id, {
      segments,
      oldLength: oldCursor,
      newLength: newCursor,
    });
  }

  let next: EditorParagraphNode =
    nextRuns.length === paragraph.runs.length &&
    nextRuns.every((run, index) => run === paragraph.runs[index])
      ? paragraph
      : { ...paragraph, runs: nextRuns };

  const style = resolveParagraphStyle(next.style, context);
  if (style !== next.style) next = { ...next, style };

  const numberingRevision = next.numberingRevision;
  if (numberingRevision && matchesRevision(context, numberingRevision.id)) {
    markMatched(context);
    if (context.action === "accept") {
      markResolved(context, numberingRevision.id);
      next = { ...next, numberingRevision: undefined };
    } else {
      pushIssue(context, {
        kind: "numbering-original-unavailable",
        revisionId: numberingRevision.id,
        path: `${path}.numberingRevision`,
        message:
          "w:numberingChange only stores the previous rendered-number cache; it cannot reconstruct the previous numId/ilvl safely.",
      });
    }
  }

  const markResult = resolveParagraphMark(next.mark, context);
  if (markResult.mark !== next.mark) {
    next = { ...next, mark: markResult.mark };
  }

  return { paragraph: next, removeBreak: markResult.removeBreak };
}

function paragraphTextLength(paragraph: EditorParagraphNode): number {
  return paragraph.runs.reduce((sum, run): number => sum + run.text.length, 0);
}

function transformBlocks(
  blocks: EditorBlockNode[],
  path: string,
  context: ResolutionContext,
): EditorBlockNode[] {
  let changed = false;
  const next: EditorBlockNode[] = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]!;
    if (block.type !== "paragraph") {
      const transformed = transformTable(
        transformBlocks,
        block,
        `${path}[${index}]`,
        context,
      );
      if (transformed !== block) changed = true;
      next.push(transformed);
      continue;
    }

    const group: Array<{
      original: EditorParagraphNode;
      result: ParagraphTransformResult;
    }> = [
      {
        original: block,
        result: transformParagraph(block, `${path}[${index}]`, context),
      },
    ];
    while (
      group[group.length - 1]!.result.removeBreak &&
      index + 1 < blocks.length &&
      blocks[index + 1]!.type === "paragraph"
    ) {
      index += 1;
      const nextParagraph = blocks[index]! as EditorParagraphNode;
      group.push({
        original: nextParagraph,
        result: transformParagraph(nextParagraph, `${path}[${index}]`, context),
      });
    }

    if (group.length === 1) {
      const transformed = group[0]!.result.paragraph;
      if (transformed !== block) changed = true;
      next.push(transformed);
      continue;
    }

    const survivor = group[group.length - 1]!;
    let prefixLength = 0;
    for (let groupIndex = 0; groupIndex < group.length - 1; groupIndex += 1) {
      const item = group[groupIndex]!;
      context.paragraphRelocations.set(item.original.id, {
        paragraphId: survivor.original.id,
        offset: prefixLength,
        preserveOffset: true,
      });
      prefixLength += paragraphTextLength(item.result.paragraph);
    }
    if (prefixLength > 0) {
      const survivorOldLength = paragraphTextLength(survivor.original);
      const existing = context.paragraphOffsetTransforms.get(
        survivor.original.id,
      );
      if (existing) {
        context.paragraphOffsetTransforms.set(survivor.original.id, {
          ...existing,
          newLength: existing.newLength + prefixLength,
          segments: existing.segments.map((segment) => ({
            ...segment,
            newStart: segment.newStart + prefixLength,
          })),
        });
      } else {
        context.paragraphOffsetTransforms.set(survivor.original.id, {
          oldLength: survivorOldLength,
          newLength:
            prefixLength + paragraphTextLength(survivor.result.paragraph),
          segments: [
            {
              oldStart: 0,
              oldEnd: survivorOldLength,
              newStart: prefixLength,
              kept: true,
            },
          ],
        });
      }
    }
    const merged: EditorParagraphNode = {
      ...survivor.result.paragraph,
      runs: group.flatMap((item) => item.result.paragraph.runs),
    };
    changed = true;
    next.push(merged);
  }
  return changed ? next : blocks;
}

const SECTION_STORY_KEYS = [
  "header",
  "firstPageHeader",
  "evenPageHeader",
  "footer",
  "firstPageFooter",
  "evenPageFooter",
] as const;

function applySectionPropertyRevisions(
  sections: EditorSection[],
  context: ResolutionContext,
): void {
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index]!;
    const revision = section.propertyRevision;
    if (!revision || !matchesRevision(context, revision.id)) continue;
    markResolved(context, revision.id);
    if (context.action === "accept") {
      sections[index] = { ...section, propertyRevision: undefined };
      continue;
    }

    const previous = structuredClone(revision.previous);
    sections[index] = {
      ...section,
      breakType: previous.breakType,
      pageSettings: previous.pageSettings,
      pageBorder: previous.pageBorder,
      pageNumbering: previous.pageNumbering,
      verticalAlignment: previous.verticalAlignment,
      textDirection: previous.textDirection,
      bidi: previous.bidi,
      propertyRevision: undefined,
    };
  }
}

function transformSectionStories(
  sections: EditorSection[],
  context: ResolutionContext,
): void {
  for (let index = 0; index < sections.length; index += 1) {
    let section = sections[index]!;
    const blocks = transformBlocks(
      section.blocks,
      `sections[${index}].blocks`,
      context,
    );
    if (blocks !== section.blocks) section = { ...section, blocks };

    for (const key of SECTION_STORY_KEYS) {
      const story = section[key];
      if (!story) continue;
      const nextStory = transformBlocks(
        story,
        `sections[${index}].${key}`,
        context,
      );
      if (nextStory !== story) section = { ...section, [key]: nextStory };
    }
    sections[index] = section;
  }
}

function transformNoteStories(
  document: EditorDocument,
  context: ResolutionContext,
): void {
  for (const key of ["footnotes", "endnotes"] as const) {
    const notes = document[key];
    if (!notes) continue;
    for (const [id, note] of Object.entries(notes.items)) {
      note.blocks = transformBlocks(
        note.blocks,
        `${key}.items[${JSON.stringify(id)}].blocks`,
        context,
      );
    }
    for (const separator of [
      "separator",
      "continuationSeparator",
      "continuationNotice",
    ] as const) {
      const blocks = notes[separator];
      if (blocks)
        notes[separator] = transformBlocks(
          blocks,
          `${key}.${separator}`,
          context,
        );
    }
  }
}

function resolve(
  document: EditorDocument,
  action: EditorTrackedRevisionAction,
  revisionId?: string,
): EditorTrackedRevisionResolutionResult {
  const context: ResolutionContext = {
    action,
    revisionId,
    changed: false,
    matched: false,
    resolvedRevisionIds: new Set<string>(),
    unresolved: [],
    unresolvedKeys: new Set<string>(),
    paragraphOffsetTransforms: new Map(),
    paragraphRelocations: new Map(),
  };

  const sections = getDocumentSectionsCanonical(document).map(cloneSection);
  const next: EditorDocument = {
    ...document,
    sections,
    footnotes: cloneFootnotes(document.footnotes),
    endnotes: cloneEndnotes(document.endnotes),
  };

  transformSectionStories(sections, context);
  transformNoteStories(next, context);
  applySectionPropertyRevisions(sections, context);
  next.bookmarks = transformAnchors(next.bookmarks, context);
  next.comments = transformAnchors(next.comments, context);
  next.permissionRanges = transformAnchors(next.permissionRanges, context);

  if (revisionId !== undefined && !context.matched) {
    context.unresolved.push({
      kind: "revision-not-found",
      revisionId,
      path: "document",
      message: `Tracked revision ${revisionId} was not found in the modeled document.`,
    });
  }

  return {
    document: context.changed ? next : document,
    changed: context.changed,
    complete: context.unresolved.length === 0,
    resolvedRevisionIds: [...context.resolvedRevisionIds],
    unresolved: context.unresolved,
  };
}

/** Resolve every modeled tracked change whose semantics are safe for the action. */
export function resolveAllTrackedRevisions(
  document: EditorDocument,
  action: EditorTrackedRevisionAction,
): EditorTrackedRevisionResolutionResult {
  return resolve(document, action);
}

/** Resolve one logical tracked revision id across every run/property it spans. */
export function resolveTrackedRevision(
  document: EditorDocument,
  revisionId: string,
  action: EditorTrackedRevisionAction,
): EditorTrackedRevisionResolutionResult {
  return resolve(document, action, revisionId);
}

/**
 * Build Word-style Final/Original projections without mutating the source model.
 * `complete` is false when the requested projection requires semantics that are
 * still preservation-only (currently previous numbering and destructive table
 * subtree reconstruction).
 */
export function projectTrackedRevisions(
  document: EditorDocument,
  view: EditorTrackedRevisionView,
): EditorTrackedRevisionResolutionResult {
  return resolveAllTrackedRevisions(
    document,
    view === "final" ? "accept" : "reject",
  );
}
