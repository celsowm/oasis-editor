import { describe, expect, it, vi } from "vitest";
import {
  ProofingIssueStore,
  type ProofingCoverage,
  type ProofingIssue,
} from "@/core/proofing/index.js";

function issue(overrides: Partial<ProofingIssue> = {}): ProofingIssue {
  return {
    start: 0,
    end: 5,
    kind: "spelling",
    language: "pt-BR",
    message: "Palavra possibly incorreta",
    suggestions: ["palavra"],
    ...overrides,
  };
}

function coverage(overrides: Partial<ProofingCoverage> = {}): ProofingCoverage {
  return {
    start: 0,
    end: 10,
    language: "pt-BR",
    spelling: "checked",
    grammar: "skipped",
    qualified: true,
    ...overrides,
  };
}

function result(overrides: Partial<Parameters<ProofingIssueStore["setResult"]>[1]> = {}) {
  return {
    issues: [issue()],
    coverage: [coverage()],
    status: "ok" as const,
    dictionaryGeneration: 3,
    checkedAt: 1000,
    ...overrides,
  };
}

describe("ProofingIssueStore", () => {
  it("stores results with stable issue ids and dedupes identical issues", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result({ issues: [issue(), issue(), issue({ end: 6 })] }));

    const state = store.get("p1");
    expect(state?.status).toBe("ok");
    expect(state?.issues).toHaveLength(2);
    expect(state?.issues[0]?.id).not.toBe(state?.issues[1]?.id);
    expect(state?.issues[0]?.paragraphKey).toBe("p1");
    expect(state?.dictionaryGeneration).toBe(3);
    expect(state?.checkedAt).toBe(1000);
    expect(state?.coverage).toHaveLength(1);
  });

  it("notifies listeners and bumps the revision on every mutation", () => {
    const store = new ProofingIssueStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.markQueued("p1");
    store.setResult("p1", result());
    expect(listener).toHaveBeenCalledTimes(2);
    const revision = store.revision;
    store.remove("p1");
    expect(store.revision).toBeGreaterThan(revision);
    unsubscribe();
    store.clear();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("keeps a throwing listener from corrupting the store", () => {
    const store = new ProofingIssueStore();
    store.subscribe(() => {
      throw new Error("boom");
    });
    expect(() => store.setResult("p1", result())).not.toThrow();
    expect(store.get("p1")?.status).toBe("ok");
  });

  it("markQueued and markChecking preserve previous issues", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    store.markQueued("p1");
    expect(store.get("p1")?.status).toBe("queued");
    expect(store.get("p1")?.issues).toHaveLength(1);

    store.markChecking("p1");
    expect(store.get("p1")?.status).toBe("checking");
    expect(store.get("p1")?.issues).toHaveLength(1);

    store.markQueued("never-seen");
    expect(store.get("never-seen")?.status).toBe("queued");
    expect(store.get("never-seen")?.issues).toEqual([]);
  });

  it("setFailure keeps prior issues and records the sanitized code", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    store.setFailure("p1", "error", "worker_timeout");
    const state = store.get("p1");
    expect(state?.status).toBe("error");
    expect(state?.error).toBe("worker_timeout");
    expect(state?.issues).toHaveLength(1);
  });

  it("remove and clear drop entries", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    store.setResult("p2", result());
    expect(store.size).toBe(2);
    expect(store.remove("p1")).toBe(true);
    expect(store.remove("p1")).toBe(false);
    store.clear();
    expect(store.size).toBe(0);
  });

  it("suppressed paragraphs are hidden from listIssues unless requested", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    store.setResult("p2", result());

    expect(store.issueCount()).toBe(2);
    expect(store.setSuppressed(["p1"], true)).toBe(true);
    expect(store.issueCount()).toBe(1);
    expect(store.issueCount({ includeSuppressed: true })).toBe(2);
    expect(store.get("p1")?.suppressed).toBe(true);
    // Unsuppressing an unchanged entry reports no change.
    expect(store.setSuppressed(["p1"], true)).toBe(false);
    expect(store.setSuppressed(["p1"], false)).toBe(true);
    expect(store.issueCount()).toBe(2);
  });

  it("suppressing an unknown paragraph creates an unchecked suppressed entry", () => {
    const store = new ProofingIssueStore();
    store.setSuppressed(["ghost"], true);
    const state = store.get("ghost");
    expect(state?.status).toBe("unchecked");
    expect(state?.suppressed).toBe(true);
    expect(store.listIssues()).toEqual([]);
  });

  it("evicts least-recently-written entries beyond capacity but never queued/checking ones", () => {
    const store = new ProofingIssueStore({ maxEntries: 2 });
    store.setResult("a", result());
    store.setResult("b", result());
    store.markQueued("a"); // refreshes recency of "a"
    store.setResult("c", result()); // evicts "b" (oldest non-queued)
    expect(store.has("a")).toBe(true);
    expect(store.has("b")).toBe(false);
    expect(store.has("c")).toBe(true);

    // A queued entry is protected even when it is the oldest.
    const store2 = new ProofingIssueStore({ maxEntries: 2 });
    store2.setResult("x", result());
    store2.setResult("y", result());
    store2.markQueued("x");
    store2.setResult("z", result()); // would evict "x" but it is queued → evicts "y"
    expect(store2.has("x")).toBe(true);
    expect(store2.has("y")).toBe(false);
    expect(store2.has("z")).toBe(true);
  });

  it("ignoreOnce filters single occurrences and clears on demand", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    const id = store.get("p1")!.issues[0]!.id;

    expect(store.ignoreOnce("p1", "missing")).toBe(false);
    expect(store.ignoreOnce("ghost", id)).toBe(false);
    expect(store.ignoreOnce("p1", id)).toBe(true);
    expect(store.ignoreOnce("p1", id)).toBe(false); // already ignored
    expect(store.isIgnoredOnce("p1", id)).toBe(true);
    expect(store.issueCount()).toBe(0);
    expect(store.issueCount({ includeIgnoredOnce: true })).toBe(1);

    expect(store.clearIgnoredOnce("p1")).toBe(true);
    expect(store.issueCount()).toBe(1);
    expect(store.clearIgnoredOnce("p1")).toBe(false); // nothing left to clear

    store.ignoreOnce("p1", id);
    expect(store.clearIgnoredOnce()).toBe(true); // clear all
    expect(store.issueCount()).toBe(1);
  });

  it("remove and clear also drop ignore-once suppressions", () => {
    const store = new ProofingIssueStore();
    store.setResult("p1", result());
    const id = store.get("p1")!.issues[0]!.id;
    store.ignoreOnce("p1", id);
    store.remove("p1");
    expect(store.isIgnoredOnce("p1", id)).toBe(false);

    store.setResult("p2", result());
    const id2 = store.get("p2")!.issues[0]!.id;
    store.ignoreOnce("p2", id2);
    store.clear();
    expect(store.isIgnoredOnce("p2", id2)).toBe(false);
  });

  it("clamps invalid capacities to 1", () => {
    const store = new ProofingIssueStore({ maxEntries: 0 });
    store.setResult("a", result());
    store.setResult("b", result());
    expect(store.size).toBe(1);
    expect(store.has("b")).toBe(true);
  });
});
