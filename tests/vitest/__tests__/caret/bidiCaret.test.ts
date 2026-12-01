import { describe, expect, it } from "vitest";
import {
  bidiCaretEdge,
  caretClusterStops,
  isRtlParagraph,
} from "@/ui/caret/bidiCaret.js";

describe("BiDi caret edge policy (CARET-07)", () => {
  it("detects RTL/LTR paragraphs by their first strong character", () => {
    expect(isRtlParagraph("שלום עולם")).toBe(true);
    expect(isRtlParagraph("مرحبا بالعالم")).toBe(true);
    expect(isRtlParagraph("Hello سلام")).toBe(false);
    expect(isRtlParagraph("123 ...")).toBe(false);
  });

  it("keeps insertion stops on grapheme boundaries", () => {
    expect(caretClusterStops("abc")).toEqual([0, 1, 2, 3]);
    const family = "a👨‍👩‍👧‍👦b";
    const stops = caretClusterStops(family);
    expect(stops).toContain(0);
    expect(stops).toContain(family.length);
    expect(stops).not.toContain(2); // inside the ZWJ cluster
  });

  it("anchors RTL clusters on their trailing edge", () => {
    const runs = [
      { start: 0, end: 5, rtl: true },
      { start: 5, end: 10, rtl: false },
    ];
    expect(bidiCaretEdge(runs, 2)).toEqual({
      edge: "trailing",
      needsShaping: false,
    });
    expect(bidiCaretEdge(runs, 7)).toEqual({
      edge: "leading",
      needsShaping: false,
    });
  });

  it("flags a direction-transition boundary as needing shaping data", () => {
    const runs = [
      { start: 0, end: 5, rtl: true },
      { start: 5, end: 10, rtl: false },
    ];
    expect(bidiCaretEdge(runs, 5).needsShaping).toBe(true);
  });

  it("fails closed for empty run sets", () => {
    expect(bidiCaretEdge([], 0)).toEqual({
      edge: "leading",
      needsShaping: false,
    });
  });
});
