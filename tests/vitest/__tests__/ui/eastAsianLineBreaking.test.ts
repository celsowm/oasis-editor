import { describe, expect, it } from "vitest";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";
import type { EditorParagraphStyle } from "@/core/model.js";
import { projectParagraphLayout } from "@/layoutProjection/paragraphPagination.js";
import {
  canBreakBetween,
  isHangingPunctuation,
  isOpeningPunctuation,
} from "@/ui/textMeasurement/scriptSpacing.js";

function measure(text: string, style: EditorParagraphStyle, width = 200) {
  const paragraph = createEditorParagraphFromRuns(
    Array.from(text, (char) => ({
      text: char,
      styles: { fontSize: 16, fontFamily: "Courier New" },
    })),
  );
  paragraph.style = style;
  return projectParagraphLayout(
    paragraph,
    undefined,
    undefined,
    undefined,
    width,
  ).lines;
}

describe("East Asian line-breaking controls", () => {
  it("applies the full kinsoku no-start and no-end character lists", () => {
    for (const char of "っゃーㇺｯｬｰ、。」）％") {
      expect(canBreakBetween("漢", char, {})).toBe(false);
      expect(canBreakBetween("漢", char, { kinsoku: false })).toBe(true);
    }
    for (const char of "「（【〈＄") {
      expect(canBreakBetween(char, "漢", {})).toBe(false);
    }
    expect(isHangingPunctuation("。")).toBe(true);
    expect(isHangingPunctuation("っ")).toBe(false);
    expect(isOpeningPunctuation("「")).toBe(true);
    expect(isOpeningPunctuation("。")).toBe(false);
  });

  it("hangs trailing closing punctuation past the margin unless overflowPunct is off", () => {
    expect(measure("ABC。", {}, 30)[0]!.endOffset).toBe(4);
    expect(measure("ABC。", { overflowPunct: false }, 30)[0]!.endOffset).toBe(
      3,
    );
  });

  it("compresses opening punctuation at line start when topLinePunct is on", () => {
    const plain = measure("「漢字", {}, 15)[0]!;
    const compressed = measure("「漢字", { topLinePunct: true }, 15)[0]!;
    expect(plain.endOffset).toBe(1);
    expect(compressed.endOffset).toBe(2);
  });
});
