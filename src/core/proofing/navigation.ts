/**
 * PF-08 finite F7 navigation over document-ordered current issues.
 *
 * The controller supplies ordering and story scoping; this pure helper only
 * chooses a target. A single call may wrap once, so Ignore Once, corrections
 * and deletions cannot trap the review loop on the same occurrence.
 */

import type { StoredProofingIssue } from "./issue-store.js";

export type ProofingNavigationDirection = "next" | "previous";

export interface ProofingNavigationReference {
  paragraphKey: string;
  /** Current logical caret/selection offset in that paragraph. */
  offset: number;
  /** Current pane issue, when one is selected. */
  issueId?: string;
}

export interface ProofingNavigationResult {
  issue: StoredProofingIssue;
  /** True only when this call wrapped to the other end of the story. */
  wrapped: boolean;
}

export function findProofingNavigationTarget(
  issues: readonly StoredProofingIssue[],
  reference: ProofingNavigationReference,
  direction: ProofingNavigationDirection = "next",
): ProofingNavigationResult | null {
  if (issues.length === 0) return null;
  const paragraphOrder = new Map<string, number>();
  for (const issue of issues) {
    if (!paragraphOrder.has(issue.paragraphKey)) {
      paragraphOrder.set(issue.paragraphKey, paragraphOrder.size);
    }
  }
  const referenceIndex = paragraphOrder.get(reference.paragraphKey);

  if (reference.issueId) {
    const currentIndex = issues.findIndex(
      (issue) =>
        issue.paragraphKey === reference.paragraphKey &&
        issue.id === reference.issueId,
    );
    if (currentIndex >= 0) {
      const candidateIndex = currentIndex + (direction === "next" ? 1 : -1);
      if (candidateIndex >= 0 && candidateIndex < issues.length) {
        return { issue: issues[candidateIndex]!, wrapped: false };
      }
      return {
        issue: direction === "next" ? issues[0]! : issues[issues.length - 1]!,
        wrapped: true,
      };
    }
  }

  if (referenceIndex !== undefined) {
    if (direction === "next") {
      const found = issues.find((issue) => {
        const index = paragraphOrder.get(issue.paragraphKey)!;
        return (
          index > referenceIndex ||
          (index === referenceIndex && issue.start >= reference.offset)
        );
      });
      if (found) return { issue: found, wrapped: false };
    } else {
      const found = [...issues].reverse().find((issue) => {
        const index = paragraphOrder.get(issue.paragraphKey)!;
        return (
          index < referenceIndex ||
          (index === referenceIndex && issue.start < reference.offset)
        );
      });
      if (found) return { issue: found, wrapped: false };
    }
  }

  return {
    issue: direction === "next" ? issues[0]! : issues[issues.length - 1]!,
    wrapped: referenceIndex !== undefined,
  };
}
