import { describe, expect, it } from "vitest";
import type { EditorSectionBreakType } from "@/core/model.js";
import { resolveSectionStartPageIndex } from "@/layoutProjection/sectionPagination.js";

describe("section start page index (OX-031 slice A)", () => {
  it.each([
    [undefined, 1, 1],
    ["nextPage", 1, 1],
    ["nextColumn", 1, 1],
    ["continuous", 1, 0],
    ["continuous", 0, 0],
    ["evenPage", 1, 1],
    ["evenPage", 2, 3],
    ["evenPage", 3, 3],
    ["oddPage", 1, 2],
    ["oddPage", 2, 2],
    ["oddPage", 3, 4],
  ] as const)(
    "%s at next-free page %i starts at %i",
    (type: EditorSectionBreakType | undefined, free, expected) => {
      expect(resolveSectionStartPageIndex(type, free)).toBe(expected);
    },
  );
  it("maps evenPage and oddPage breaks to parity-aware page indices", () => {
    expect(resolveSectionStartPageIndex("evenPage", 1)).toBe(1);
    expect(resolveSectionStartPageIndex("evenPage", 2)).toBe(3);
    expect(resolveSectionStartPageIndex("oddPage", 1)).toBe(2);
    expect(resolveSectionStartPageIndex("oddPage", 2)).toBe(2);
  });

  it("keeps continuous, nextPage and nextColumn behavior", () => {
    expect(resolveSectionStartPageIndex("continuous", 1)).toBe(0);
    expect(resolveSectionStartPageIndex("nextPage", 1)).toBe(1);
    expect(resolveSectionStartPageIndex("nextColumn", 1)).toBe(1);
    expect(resolveSectionStartPageIndex(undefined, 1)).toBe(1);
  });
});
