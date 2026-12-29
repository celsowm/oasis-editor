import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getSelectedImageAlt,
  getSelectedImageDecorative,
  setSelectedImageAlt,
  setSelectedImageDecorative,
} from "@/core/commands/image.js";
import {
  getSelectedTextBoxAlt,
  getSelectedTextBoxDecorative,
  setSelectedTextBoxAlt,
  setSelectedTextBoxDecorative,
} from "@/core/commands/textBoxBodyCommands.js";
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
  resolveImageAccessibleName,
  resolveTextBoxAccessibleName,
} from "@/core/accessibility/drawingAccessibility.js";
import { collectInlineImagesFromLines } from "@/ui/canvas/canvasInlineReaders.js";

function imageState(image: EditorImageRunData): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "\uFFFC", image },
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

function textBoxState(textBox: EditorTextBoxData): EditorState {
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

const image: EditorImageRunData = {
  src: "asset:1",
  width: 120,
  height: 80,
};
const textBox: EditorTextBoxData = { width: 120, height: 80, blocks: [] };

describe("decorative drawings workflow", () => {
  it("marks an image decorative, clears alt text, and restores informative state", () => {
    const state = setSelectedImageAlt(imageState(image), "Chart");
    expect(getSelectedImageAlt(state)).toBe("Chart");
    expect(getSelectedImageDecorative(state)).toBe(false);

    const decorative = setSelectedImageDecorative(state, true);
    expect(getSelectedImageDecorative(decorative)).toBe(true);
    expect(getSelectedImageAlt(decorative)).toBeNull();

    const informative = setSelectedImageAlt(decorative, "Logo");
    expect(getSelectedImageDecorative(informative)).toBe(false);
    expect(getSelectedImageAlt(informative)).toBe("Logo");

    const cleared = setSelectedImageDecorative(informative, false);
    expect(getSelectedImageDecorative(cleared)).toBe(false);
    expect(getSelectedImageAlt(cleared)).toBe("Logo");
  });

  it("does the same for text boxes", () => {
    const state = setSelectedTextBoxAlt(textBoxState(textBox), "Callout");
    expect(getSelectedTextBoxAlt(state)).toBe("Callout");
    expect(getSelectedTextBoxDecorative(state)).toBe(false);

    const decorative = setSelectedTextBoxDecorative(state, true);
    expect(getSelectedTextBoxDecorative(decorative)).toBe(true);
    expect(getSelectedTextBoxAlt(decorative)).toBeNull();

    const informative = setSelectedTextBoxAlt(decorative, "Note");
    expect(getSelectedTextBoxDecorative(informative)).toBe(false);
    expect(getSelectedTextBoxAlt(informative)).toBe("Note");
  });

  it("hides decorative or hidden drawings from accessible names", () => {
    expect(resolveImageAccessibleName({ alt: "Diagram" })).toBe("Diagram");
    expect(resolveImageAccessibleName({ alt: "Diagram", decorative: true })).toBeUndefined();
    expect(resolveImageAccessibleName({ alt: "Diagram", hidden: true })).toBeUndefined();
    expect(resolveTextBoxAccessibleName({ alt: "Callout" })).toBe("Callout");
    expect(resolveTextBoxAccessibleName({ alt: "Callout", decorative: true })).toBeUndefined();
  });

  it("carries decorative and accessible metadata into canvas snapshots", () => {
    const images = collectInlineImagesFromLines({
      lines: [
        {
          top: 0,
          height: 20,
          slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
          fragments: [
            {
              startOffset: 0,
              endOffset: 1,
              image: {
                width: 20,
                height: 10,
                alt: "Decorative line",
                decorative: true,
              },
            },
          ],
        },
      ],
      paragraphId: "p",
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 0,
      lineTopOffset: 0,
      lineLeftOffset: 0,
    });
    expect(images[0]?.decorative).toBe(true);
    expect(images[0]?.accessibleName).toBeUndefined();

    const informative = collectInlineImagesFromLines({
      lines: [
        {
          top: 0,
          height: 20,
          slots: [{ offset: 0, left: 0, top: 0, height: 20 }],
          fragments: [
            {
              startOffset: 0,
              endOffset: 1,
              image: { width: 20, height: 10, alt: "Chart" },
            },
          ],
        },
      ],
      paragraphId: "p",
      paragraphIndex: 0,
      zone: "main",
      pageIndex: 0,
      lineTopOffset: 0,
      lineLeftOffset: 0,
    });
    expect(informative[0]?.accessibleName).toBe("Chart");
  });

  it("keeps decorative metadata on imported and exported drawings", () => {
    const state = imageState({ ...image, alt: "Chart" });
    const decorative = setSelectedImageDecorative(state, true);
    const nextImage = getRunImage(
      getParagraphs(decorative)[0]!.runs[0]!,
    )!;
    expect(nextImage.decorative).toBe(true);
    expect(nextImage.alt).toBeUndefined();
    const textState = setSelectedTextBoxDecorative(
      setSelectedTextBoxAlt(textBoxState(textBox), "Note"),
      true,
    );
    const nextBox = getRunTextBox(getParagraphs(textState)[0]!.runs[0]!)!;
    expect(nextBox.decorative).toBe(true);
    expect(nextBox.alt).toBeUndefined();
  });
});
