import type {
  EditorTextStyle,
  EditorParagraphStyle,
  EditorTableStyle,
  EditorTableRowStyle,
  EditorTableCellStyle,
} from "@/core/model.js";
import {
  cloneParagraphStyle,
  cloneStyle,
} from "@/core/textStyle/textStyleMutations.js";
import {
  matchesRevision,
  markResolved,
  type ResolutionContext,
} from "./trackedRevisionContext.js";

function stripTextPropertyRevision(
  style: EditorTextStyle | undefined,
): EditorTextStyle | undefined {
  const next = cloneStyle(style);
  if (!next) return undefined;
  delete next.propertyRevision;
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripParagraphPropertyRevision(
  style: EditorParagraphStyle | undefined,
): EditorParagraphStyle | undefined {
  const next = cloneParagraphStyle(style);
  if (!next) return undefined;
  delete next.propertyRevision;
  return Object.keys(next).length > 0 ? next : undefined;
}

export function resolveTextStyle(
  style: EditorTextStyle | undefined,
  context: ResolutionContext,
): EditorTextStyle | undefined {
  const revision = style?.propertyRevision;
  if (!revision || !matchesRevision(context, revision.id)) return style;
  markResolved(context, revision.id);
  if (context.action === "accept") {
    return stripTextPropertyRevision(style);
  }
  return stripTextPropertyRevision(revision.previous);
}

export function resolveParagraphStyle(
  style: EditorParagraphStyle | undefined,
  context: ResolutionContext,
): EditorParagraphStyle | undefined {
  const revision = style?.propertyRevision;
  if (!revision || !matchesRevision(context, revision.id)) return style;
  markResolved(context, revision.id);
  if (context.action === "accept") {
    return stripParagraphPropertyRevision(style);
  }
  return stripParagraphPropertyRevision(revision.previous);
}

export function resolveTableStyle(
  style: EditorTableStyle | undefined,
  context: ResolutionContext,
): EditorTableStyle | undefined {
  const revision = style?.revision;
  if (!revision || !matchesRevision(context, revision.id)) return style;
  markResolved(context, revision.id);
  const next = structuredClone(
    context.action === "accept" ? style : revision.previous,
  );
  delete next.revision;
  return next;
}

export function resolveStructuralStyle<
  T extends EditorTableRowStyle | EditorTableCellStyle,
>(style: T | undefined, context: ResolutionContext): T | undefined {
  const revision = style?.propertyRevision;
  if (!revision || !matchesRevision(context, revision.id)) return style;
  markResolved(context, revision.id);
  const structuralRevision = style.revision
    ? structuredClone(style.revision)
    : undefined;
  const next = structuredClone(
    context.action === "accept" ? style : revision.previous,
  );
  delete next.propertyRevision;
  if (structuralRevision) next.revision = structuralRevision;
  return next as T;
}
