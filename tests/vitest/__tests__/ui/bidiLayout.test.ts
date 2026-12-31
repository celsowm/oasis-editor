import { describe, expect, it } from "vitest";
import { createEditorParagraph } from "@/core/editorState.js";
import {
  bidiVisualOrder,
  mirrorBidiChar,
  resolveBidiLevels,
} from "@/core/text/bidi.js";
import { projectParagraphLayout } from "@/layoutProjection/paragraphPagination.js";

describe("bidi levels and visual order", () => {
  it("reorders levels with UAX #9 rule L2", () => {
    expect(bidiVisualOrder([0, 0, 0, 1, 1, 1, 2, 2])).toEqual([
      0, 1, 2, 6, 7, 5, 4, 3,
    ]);
    expect(bidiVisualOrder([1, 1, 1])).toEqual([2, 1, 0]);
    expect(bidiVisualOrder([0, 0])).toEqual([0, 1]);
  });

  it("assigns embedded LTR and number levels inside an RTL paragraph", () => {
    const text = "سلام Word ۱۴۰۳";
    const chars = Array.from(text).map((char) => ({ char }));
    const levels = resolveBidiLevels(chars, true);
    expect(levels[0]).toBe(1);
    const latinStart = text.indexOf("Word");
    expect(levels[latinStart]).toBe(2);
    const digitStart = text.indexOf("۱۴۰۳");
    expect(levels[digitStart]).toBe(2);
  });

  it("mirrors paired brackets only at odd levels", () => {
    expect(mirrorBidiChar("(", 1)).toBe(")");
    expect(mirrorBidiChar(")", 1)).toBe("(");
    expect(mirrorBidiChar("(", 2)).toBe("(");
  });
});

function slotsFor(text: string, bidi: boolean) {
  const paragraph = createEditorParagraph(text);
  paragraph.style = { bidi };
  const layout = projectParagraphLayout(
    paragraph,
    0,
    1,
    undefined,
    600,
  );
  const line = layout.lines[0]!;
  return (offset: number) =>
    line.slots.find((slot) => slot.offset === offset)?.left ?? NaN;
}

describe("bidi layout ordering", () => {
  it("keeps Latin left-to-right while reversing Hebrew in an RTL paragraph", () => {
    const slot = slotsFor("אבג abc", true);
    expect(slot(4)).toBeLessThan(slot(5));
    expect(slot(5)).toBeLessThan(slot(6));
    expect(slot(6)).toBeLessThan(slot(3));
    expect(slot(3)).toBeLessThan(slot(2));
    expect(slot(2)).toBeLessThan(slot(1));
    expect(slot(1)).toBeLessThan(slot(0));
  });

  it("reverses an embedded Hebrew run in an LTR paragraph", () => {
    const slot = slotsFor("abc אבג", false);
    expect(slot(0)).toBeLessThan(slot(1));
    expect(slot(1)).toBeLessThan(slot(2));
    expect(slot(2)).toBeLessThan(slot(3));
    expect(slot(3)).toBeLessThan(slot(6));
    expect(slot(6)).toBeLessThan(slot(5));
    expect(slot(5)).toBeLessThan(slot(4));
  });

  it("right-aligns an RTL paragraph and marks mirrored brackets", () => {
    const paragraph = createEditorParagraph("אבג (abc)");
    paragraph.style = { bidi: true };
    const layout = projectParagraphLayout(
      paragraph,
      0,
      1,
      undefined,
      600,
    );
    const line = layout.lines[0]!;
    const slot = (offset: number) =>
      line.slots.find((candidate) => candidate.offset === offset);
    expect(slot(0)!.left).toBeGreaterThan(500);
    expect(slot(4)!.mirrored).toBe(true);
    expect(slot(8)!.mirrored).toBe(true);
  });
});
