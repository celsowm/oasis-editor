import { describe, expect, it } from "vitest";
import {
  CARET_SCROLL_MARGIN_X_PX,
  CARET_SCROLL_MARGIN_Y_PX,
  caretScrollOvershoot,
  computeCaretScrollDelta,
  isWholeStorySelection,
  shouldRevealCaret,
} from "@/ui/caret/caretScrollFollow.js";
import type { CaretCause, CaretRect } from "@/ui/caret/caretTiming.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { setSelection } from "@/core/commands/selection.js";

const rect = (
  left: number,
  top: number,
  right: number,
  bottom: number,
): CaretRect => ({ left, top, right, bottom });

describe("caret scroll follow (Wordcraft overshoot parity)", () => {
  it("overshoots only the edge the expanded caret crosses", () => {
    expect(caretScrollOvershoot(10, 20, 0, 100)).toBe(0);
    expect(caretScrollOvershoot(-5, 20, 0, 100)).toBe(-5);
    expect(caretScrollOvershoot(10, 120, 0, 100)).toBe(20);
    // When the target is larger than the view, the start edge wins.
    expect(caretScrollOvershoot(-5, 120, 0, 100)).toBe(-5);
  });

  it("expands the caret by 40 px horizontally and 60 px vertically", () => {
    const viewport = rect(100, 200, 500, 600);
    // Expanded rect is [440, 522] x [240, 380]: only the right edge crosses.
    expect(computeCaretScrollDelta(rect(480, 300, 482, 320), viewport)).toEqual(
      { left: 22, top: 0 },
    );
    // Expanded rect is [100, 182] x [50, 190]: only the top edge crosses.
    expect(computeCaretScrollDelta(rect(140, 110, 142, 130), viewport)).toEqual(
      { left: 0, top: -150 },
    );
    // Still inside the margin on both axes.
    expect(computeCaretScrollDelta(rect(405, 270, 407, 290), viewport)).toEqual(
      { left: 0, top: 0 },
    );
  });

  it("returns both axis deltas for a caret outside two edges", () => {
    const viewport = rect(100, 200, 500, 600);
    // Expanded max is (550, 610): both far edges cross.
    expect(computeCaretScrollDelta(rect(480, 530, 510, 550), viewport)).toEqual(
      {
        left: 510 + CARET_SCROLL_MARGIN_X_PX - 500,
        top: 550 + CARET_SCROLL_MARGIN_Y_PX - 600,
      },
    );
  });

  it("reveals only keyboard and typing causes unless suppressed", () => {
    for (const cause of ["keyboard", "typing"] as const) {
      expect(shouldRevealCaret(cause)).toBe(true);
    }
    for (const cause of [
      "pointer",
      "programmatic",
      "composition",
      "history",
      "view",
      "scroll",
      "reset",
    ] as const) {
      expect(shouldRevealCaret(cause)).toBe(false);
    }
    for (const cause of ["keyboard", "typing"] as const) {
      expect(shouldRevealCaret(cause as CaretCause, { suppress: true })).toBe(
        false,
      );
      expect(shouldRevealCaret(cause, { wholeStorySelection: true })).toBe(
        false,
      );
    }
  });

  it("recognizes only a non-collapsed whole active-story selection", () => {
    const first = createEditorParagraph("abc");
    const second = createEditorParagraph("defg");
    const base = createEditorStateFromDocument(
      createEditorDocument([first, second]),
    );
    const firstStart = paragraphOffsetToPosition(first, 0);
    const firstEnd = paragraphOffsetToPosition(first, 3);
    const lastEnd = paragraphOffsetToPosition(second, 4);

    expect(isWholeStorySelection(base)).toBe(false);
    expect(
      isWholeStorySelection(
        setSelection(base, { anchor: firstStart, focus: firstEnd }),
      ),
    ).toBe(false);
    expect(
      isWholeStorySelection(
        setSelection(base, { anchor: lastEnd, focus: firstStart }),
      ),
    ).toBe(true);
  });
});
