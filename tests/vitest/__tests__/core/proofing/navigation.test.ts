import { describe, expect, it } from "vitest";
import {
  findProofingNavigationTarget,
  type StoredProofingIssue,
} from "@/core/proofing/index.js";

function issue(
  paragraphKey: string,
  id: string,
  start: number,
  end = start + 5,
): StoredProofingIssue {
  return {
    paragraphKey,
    id,
    start,
    end,
    kind: "spelling",
    language: "pt-BR",
    message: "Erro",
    suggestions: [],
  };
}

const ISSUES = [
  issue("p1", "a", 0),
  issue("p1", "b", 10),
  issue("p2", "c", 2),
  issue("p3", "d", 0),
];

describe("findProofingNavigationTarget", () => {
  it("advances and retreats from the current issue with one bounded wrap", () => {
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "p1", offset: 5, issueId: "a" },
        "next",
      ),
    ).toEqual({ issue: ISSUES[1], wrapped: false });
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "p3", offset: 5, issueId: "d" },
        "next",
      ),
    ).toEqual({ issue: ISSUES[0], wrapped: true });
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "p1", offset: 0, issueId: "a" },
        "previous",
      ),
    ).toEqual({ issue: ISSUES[3], wrapped: true });
  });

  it("uses the selection position when the current issue disappeared", () => {
    // This is the post-correction/post-deletion case: the old id is stale, but
    // F7 still advances from the logical selection instead of restarting.
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "p1", offset: 5, issueId: "deleted" },
        "next",
      ),
    ).toEqual({ issue: ISSUES[1], wrapped: false });
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "p2", offset: 2, issueId: "deleted" },
        "next",
      ),
    ).toEqual({ issue: ISSUES[2], wrapped: false });
  });

  it("cannot loop on an ignored occurrence", () => {
    const withoutIgnored = ISSUES.filter((entry) => entry.id !== "b");
    const first = findProofingNavigationTarget(
      withoutIgnored,
      { paragraphKey: "p1", offset: 5, issueId: "a" },
      "next",
    );
    expect(first?.issue.id).toBe("c");
    const second = findProofingNavigationTarget(
      withoutIgnored,
      { paragraphKey: "p2", offset: 7, issueId: "c" },
      "next",
    );
    expect(second?.issue.id).toBe("d");
  });

  it("handles missing paragraphs and empty coverage without inventing issues", () => {
    expect(
      findProofingNavigationTarget([], { paragraphKey: "p1", offset: 0 }),
    ).toBeNull();
    expect(
      findProofingNavigationTarget(
        ISSUES,
        { paragraphKey: "unknown", offset: 0 },
        "next",
      ),
    ).toEqual({ issue: ISSUES[0], wrapped: false });
  });
});
