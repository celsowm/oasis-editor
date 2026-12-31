import type {
  EditorBlockNode,
  EditorDocument,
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

function transformParagraph(
  paragraph: EditorParagraphNode,
  path: string,
  context: ResolutionContext,
): EditorParagraphNode {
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

  return next;
}

function transformBlocks(
  blocks: EditorBlockNode[],
  path: string,
  context: ResolutionContext,
): EditorBlockNode[] {
  let changed = false;
  const next = blocks.map((block, index): EditorBlockNode => {
    const blockPath = `${path}[${index}]`;
    const transformed =
      block.type === "paragraph"
        ? transformParagraph(block, blockPath, context)
        : transformTable(transformBlocks, block, blockPath, context);
    if (transformed !== block) changed = true;
    return transformed;
  });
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
