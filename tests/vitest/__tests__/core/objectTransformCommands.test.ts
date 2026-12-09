/**
 * OT-03 semantic commands keep gesture-grade precision: fractional sizes and
 * angles survive the document model; only the ribbon's numeric adapters
 * quantize on purpose.
 */
import { describe, expect, it } from "vitest";
import {
  getParagraphs,
  getRunImage,
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorState,
  type EditorTextBoxData,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  resizeSelectedImage,
  rotateSelectedImage,
} from "@/core/commands/image.js";
import {
  resizeSelectedTextBox,
  rotateSelectedTextBox,
} from "@/core/commands/textBox.js";

function buildState(
  run: { image: EditorImageRunData } | { textBox: EditorTextBoxData },
): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", ...run } as never,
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

const imageState = (): EditorState =>
  buildState({ image: { src: "asset:1", width: 200, height: 100 } });
const textBoxState = (): EditorState =>
  buildState({ textBox: { width: 150, height: 100, blocks: [] } });

function image(state: EditorState): EditorImageRunData {
  return getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
}

function textBox(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

describe("image transform commands keep fractional values", () => {
  it("stores resize dimensions without rounding", () => {
    const next = resizeSelectedImage(imageState(), 100.4, 50.6);
    expect(image(next).width).toBeCloseTo(100.4, 9);
    expect(image(next).height).toBeCloseTo(50.6, 9);
  });

  it("clamps to the minimum without rounding the other axis", () => {
    const next = resizeSelectedImage(imageState(), 3.2, 77.75);
    expect(image(next).width).toBe(24);
    expect(image(next).height).toBeCloseTo(77.75, 9);
  });

  it("ignores non-finite dimensions", () => {
    const next = resizeSelectedImage(imageState(), NaN, 60.5);
    expect(image(next).width).toBe(200);
    expect(image(next).height).toBeCloseTo(60.5, 9);
  });

  it("stores fractional rotation and normalizes into [0, 360)", () => {
    expect(image(rotateSelectedImage(imageState(), 30.25)).rotation).toBeCloseTo(
      30.25,
      9,
    );
    expect(image(rotateSelectedImage(imageState(), -0.5)).rotation).toBeCloseTo(
      359.5,
      9,
    );
    expect(image(rotateSelectedImage(imageState(), 720.25)).rotation).toBeCloseTo(
      0.25,
      9,
    );
  });

  it("keeps the selection after a transform", () => {
    const before = imageState();
    const next = resizeSelectedImage(before, 120.5, 60.25);
    expect(next.selection.anchor.paragraphId).toBe(
      before.selection.anchor.paragraphId,
    );
  });
});

describe("text-box transform commands keep fractional values", () => {
  it("stores resize dimensions without rounding", () => {
    const next = resizeSelectedTextBox(textBoxState(), 120.25, 60.5);
    expect(textBox(next).width).toBeCloseTo(120.25, 9);
    expect(textBox(next).height).toBeCloseTo(60.5, 9);
  });

  it("stores fractional rotation", () => {
    expect(
      textBox(rotateSelectedTextBox(textBoxState(), 12.75)).rotation,
    ).toBeCloseTo(12.75, 9);
  });
});
