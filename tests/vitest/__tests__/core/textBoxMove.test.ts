import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getParagraphs,
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorState,
  type EditorParagraphNode,
  type EditorTextBoxData,
} from "@/core/model.js";
import { moveSelectedFloatingTextBoxBy } from "@/core/commands/textBox.js";
import {
  moveSelectedTextBoxToPosition,
  reanchorSelectedFloatingTextBox,
} from "@/core/commands/textBox.js";
import { EMU_PER_PX } from "@/core/units.js";

function floatingBox(): EditorTextBoxData {
  return {
    width: 150,
    height: 100,
    blocks: [],
    floating: {
      type: "floating",
      wrap: "square",
      positionH: { relativeFrom: "column", offset: 10 * EMU_PER_PX },
      positionV: { relativeFrom: "paragraph", offset: 20 * EMU_PER_PX },
    },
  };
}

function buildState(textBox: EditorTextBoxData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", textBox },
    { text: "after" },
  ]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 0),
      focus: paragraphOffsetToPosition(paragraph, 1),
    },
  };
}

function selectedBox(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

describe("free floating text box translation", () => {
  it("moves both offsets by the page-space delta", () => {
    const next = moveSelectedFloatingTextBoxBy(
      buildState(floatingBox()),
      15,
      -7,
    );
    const floating = selectedBox(next).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(25 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(13 * EMU_PER_PX, 6);
  });

  it("keeps the object selected and leaves sibling runs alone", () => {
    const next = moveSelectedFloatingTextBoxBy(
      buildState(floatingBox()),
      5,
      5,
    );
    const paragraph = getParagraphs(next)[0]!;
    expect(paragraph.runs[1]!.kind).toBe("text");
    expect(next.selection.anchor.paragraphId).toBe(paragraph.id);
  });

  it("is identity for inline boxes", () => {
    const state = buildState({ width: 150, height: 100, blocks: [] });
    expect(moveSelectedFloatingTextBoxBy(state, 10, 10)).toBe(state);
  });

  it("is identity for zero or non-finite deltas", () => {
    const state = buildState(floatingBox());
    expect(moveSelectedFloatingTextBoxBy(state, 0, 0)).toBe(state);
    expect(moveSelectedFloatingTextBoxBy(state, Number.NaN, 1)).toBe(state);
    expect(moveSelectedFloatingTextBoxBy(state, 1, Number.POSITIVE_INFINITY)).toBe(
      state,
    );
  });

  it("does not translate an aligned axis without materializing it", () => {
    const box = floatingBox();
    box.floating!.positionH = {
      relativeFrom: "column",
      align: "center",
      offset: 10 * EMU_PER_PX,
    };
    const next = moveSelectedFloatingTextBoxBy(buildState(box), 15, 0);
    const floating = selectedBox(next).floating!;
    expect(floating.positionH?.align).toBe("center");
    expect(floating.positionH?.offset).toBeCloseTo(10 * EMU_PER_PX, 6);
  });
});

function twoParagraphState(): {
  state: EditorState;
  source: EditorParagraphNode;
  target: EditorParagraphNode;
} {
  const source = createEditorParagraphFromRuns([
    { text: "\uFFFC", textBox: floatingBox() },
    { text: "source" },
  ]);
  const target = createEditorParagraphFromRuns([{ text: "target" }]);
  const base = createEditorStateFromDocument(
    createEditorDocument([source, target]),
  );
  return {
    state: {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(source, 0),
        focus: paragraphOffsetToPosition(source, 1),
      },
    },
    source,
    target,
  };
}

function boxIn(paragraph: EditorParagraphNode): EditorTextBoxData | null {
  const run = paragraph.runs.find((candidate) => candidate.kind === "textBox");
  return run ? (getRunTextBox(run) ?? null) : null;
}

describe("cross-page floating text box reanchor", () => {
  it("moves the run and rebases both offsets, restoring the selection", () => {
    const { state, target } = twoParagraphState();
    const next = reanchorSelectedFloatingTextBox(
      state,
      paragraphOffsetToPosition(target, 0),
      42,
      64,
    );

    const paragraphs = getParagraphs(next);
    expect(boxIn(paragraphs[0]!)).toBeNull();
    const moved = boxIn(paragraphs[1]!)!;
    expect(moved.floating?.positionH?.offset).toBeCloseTo(42 * EMU_PER_PX, 6);
    expect(moved.floating?.positionV?.offset).toBeCloseTo(64 * EMU_PER_PX, 6);
    expect(next.selection.focus.paragraphId).toBe(paragraphs[1]!.id);
  });

  it("materializes an aligned axis as an explicit offset", () => {
    const { state, target } = twoParagraphState();
    const sourceParagraph = getParagraphs(state)[0]!;
    const sourceBox = getRunTextBox(sourceParagraph.runs[0]!)!;
    sourceBox.floating!.positionH = {
      relativeFrom: "column",
      align: "center",
      offset: 0,
    };
    const next = reanchorSelectedFloatingTextBox(
      state,
      paragraphOffsetToPosition(target, 0),
      12,
      34,
    );
    const floating = boxIn(getParagraphs(next)[1]!)!.floating!;
    expect(floating.positionH?.align).toBeUndefined();
    expect(floating.positionH?.offset).toBeCloseTo(12 * EMU_PER_PX, 6);
  });

  it("applies offsets in place when the target is the same paragraph", () => {
    const { state, source } = twoParagraphState();
    const next = reanchorSelectedFloatingTextBox(
      state,
      paragraphOffsetToPosition(source, 0),
      7,
      9,
    );
    const floating = boxIn(getParagraphs(next)[0]!)!.floating!;
    expect(floating.positionH?.offset).toBeCloseTo(7 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(9 * EMU_PER_PX, 6);
  });

  it("is identity for inline boxes and non-finite offsets", () => {
    const inline = buildState({ width: 150, height: 100, blocks: [] });
    expect(
      reanchorSelectedFloatingTextBox(
        inline,
        paragraphOffsetToPosition(getParagraphs(inline)[0]!, 0),
        1,
        2,
      ),
    ).toBe(inline);

    const { state, target } = twoParagraphState();
    expect(
      reanchorSelectedFloatingTextBox(
        state,
        paragraphOffsetToPosition(target, 0),
        Number.NaN,
        0,
      ),
    ).toBe(state);
  });

  it("moves the run without touching offsets via the plain move command", () => {
    const { state, target } = twoParagraphState();
    const next = moveSelectedTextBoxToPosition(
      state,
      paragraphOffsetToPosition(target, 0),
    );
    const paragraphs = getParagraphs(next);
    expect(boxIn(paragraphs[0]!)).toBeNull();
    expect(boxIn(paragraphs[1]!)?.floating?.positionH?.offset).toBeCloseTo(
      10 * EMU_PER_PX,
      6,
    );
  });

  it("refuses to reassign a locked anchor but still allows geometry moves", () => {
    const box = floatingBox();
    box.floating!.locked = true;
    const anchor = createEditorParagraphFromRuns([
      { text: "\uFFFC", textBox: box },
      { text: "source" },
    ]);
    const target = createEditorParagraphFromRuns([{ text: "target" }]);
    const base = createEditorStateFromDocument(
      createEditorDocument([anchor, target]),
    );
    const state: EditorState = {
      ...base,
      selection: {
        anchor: paragraphOffsetToPosition(anchor, 0),
        focus: paragraphOffsetToPosition(anchor, 1),
      },
    };

    const reanchored = reanchorSelectedFloatingTextBox(
      state,
      paragraphOffsetToPosition(target, 0),
      42,
      64,
    );
    expect(reanchored).toBe(state);

    const moved = moveSelectedFloatingTextBoxBy(state, 5, 6);
    const floating = boxIn(getParagraphs(moved)[0]!)!.floating!;
    expect(floating.positionH?.offset).toBeCloseTo(15 * EMU_PER_PX, 6);
    expect(floating.positionV?.offset).toBeCloseTo(26 * EMU_PER_PX, 6);
    expect(floating.locked).toBe(true);
  });
});
