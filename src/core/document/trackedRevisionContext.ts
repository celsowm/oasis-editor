import type { EditorDocument, EditorBlockNode } from "@/core/model.js";

export type EditorTrackedRevisionAction = "accept" | "reject";
export type EditorTrackedRevisionView = "final" | "original";

export type EditorTrackedRevisionIssueKind =
  | "revision-not-found"
  | "numbering-original-unavailable"
  | "structural-removal-unavailable"
  | "cell-merge-original-unavailable"
  | "table-property-exception-original-unavailable";

export interface EditorTrackedRevisionIssue {
  kind: EditorTrackedRevisionIssueKind;
  revisionId?: string;
  path: string;
  message: string;
}

export interface EditorTrackedRevisionResolutionResult {
  document: EditorDocument;
  changed: boolean;
  complete: boolean;
  resolvedRevisionIds: string[];
  unresolved: EditorTrackedRevisionIssue[];
}

export interface ResolutionContext {
  action: EditorTrackedRevisionAction;
  revisionId?: string;
  changed: boolean;
  matched: boolean;
  resolvedRevisionIds: Set<string>;
  unresolved: EditorTrackedRevisionIssue[];
  unresolvedKeys: Set<string>;
  paragraphOffsetTransforms: Map<string, ParagraphOffsetTransform>;
  paragraphRelocations: Map<string, AnchorRelocation | null>;
}

export interface ParagraphOffsetSegment {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  kept: boolean;
}

export interface ParagraphOffsetTransform {
  segments: ParagraphOffsetSegment[];
  oldLength: number;
  newLength: number;
}

export interface AnchorRelocation {
  paragraphId: string;
  /** Offset in the already-transformed target paragraph. */
  offset: number;
  /** Add the original anchor offset to `offset` instead of replacing it. */
  preserveOffset?: boolean;
}

export function matchesRevision(
  context: ResolutionContext,
  revisionId: string,
): boolean {
  return context.revisionId === undefined || context.revisionId === revisionId;
}

export function markMatched(context: ResolutionContext): void {
  context.matched = true;
}

export function markResolved(
  context: ResolutionContext,
  revisionId: string,
): void {
  context.matched = true;
  context.changed = true;
  context.resolvedRevisionIds.add(revisionId);
}

export function pushIssue(
  context: ResolutionContext,
  issue: EditorTrackedRevisionIssue,
): void {
  context.matched = true;
  const key = `${issue.kind}:${issue.revisionId ?? ""}:${issue.path}`;
  if (context.unresolvedKeys.has(key)) return;
  context.unresolvedKeys.add(key);
  context.unresolved.push(issue);
}

export type TransformBlocks = (
  blocks: EditorBlockNode[],
  path: string,
  context: ResolutionContext,
) => EditorBlockNode[];
