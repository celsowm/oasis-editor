/**
 * OT-00 baseline characterization for the Object Transform 2.0 plan.
 *
 * Each `it.fails` marks the *desired* invariant that the current runtime does
 * not satisfy, so CI stays green while the defect stays pinned. When a fix
 * lands the test starts passing and Vitest reports "expected test to fail",
 * forcing the marker to be removed in the same change.
 *
 * Baseline: Oasis c2cf45d5 (plan pin); see
 * docs/object-transform-wordcraft-parity-plan.md §2 and
 * docs/object-transform-implementation-evidence.md.
 */

import { describe, expect, it } from "vitest";
import {
  getParagraphs,
  getRunImage,
  getRunTextBox,
  paragraphOffsetToPosition,
  type EditorImageRunData,
  type EditorLayoutFragment,
  type EditorState,
  type EditorTextBoxData,
} from "@/core/model.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { resizeSelectedImage } from "@/core/commands/image.js";
import { resizeSelectedTextBox } from "@/core/commands/textBox.js";
import {
  applyMoveWithText,
  wrapPresetToFloating,
} from "@/core/commands/floatingLayout.js";
import { resolveResizedDimensions } from "@/ui/resizeGeometry.js";
import {
  collectParagraphFloatingExclusions,
  resolveFloatingObjectRect,
} from "@/layoutProjection/floatingObjects.js";

function buildImageState(image: EditorImageRunData): EditorState {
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

function buildTextBoxState(textBox: EditorTextBoxData): EditorState {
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

const baseImage: EditorImageRunData = { src: "asset:1", width: 200, height: 100 };
const baseTextBox: EditorTextBoxData = { width: 150, height: 100, blocks: [] };

const pageSettings = {
  width: 800,
  height: 1000,
  margins: {
    top: 80,
    right: 80,
    bottom: 80,
    left: 80,
    header: 40,
    footer: 40,
    gutter: 0,
  },
};

describe("OT-B02 resize geometry ignores rotation (characterization)", () => {
  it("treats the page-space delta as if the object were unrotated", () => {
    // The solver has no rotation input at all: a page-space delta of (10, 10)
    // grows the width by 10, whereas the local-axis projection of a 45° frame
    // would grow it by 10·√2 ≈ 14.142. The rotation-aware replacement is
    // pinned in tests/vitest/__tests__/core/objectResize.test.ts.
    const result = resolveResizedDimensions(
      {
        handleDirection: "e",
        startWidth: 200,
        startHeight: 100,
        aspectRatio: 2,
      },
      10,
      10,
      false,
      1000,
    );
    expect(result).toEqual({ width: 210, height: 100 });
  });
});

describe("OT-B03 resize keeps fractional dimensions (fixed in OT-03)", () => {
  it("keeps fractional image dimensions inside the document model", () => {
    const next = resizeSelectedImage(buildImageState(baseImage), 100.4, 50.6);
    const image = getRunImage(getParagraphs(next)[0]!.runs[0]!)!;
    expect(image.width).toBeCloseTo(100.4, 9);
    expect(image.height).toBeCloseTo(50.6, 9);
  });

  it("keeps fractional text-box dimensions inside the document model", () => {
    const next = resizeSelectedTextBox(
      buildTextBoxState(baseTextBox),
      120.25,
      60.5,
    );
    const textBox = getRunTextBox(getParagraphs(next)[0]!.runs[0]!)!;
    expect(textBox.width).toBeCloseTo(120.25, 9);
    expect(textBox.height).toBeCloseTo(60.5, 9);
  });
});

describe("OT-B06 toggling the anchor reference preserves position (fixed in OT-04)", () => {
  it("preserves the resolved position when switching paragraph → page", () => {
    const floating = wrapPresetToFloating(undefined, "square")!;
    const object = { width: 100, height: 50, floating };
    const resolve = (layout: typeof floating): number =>
      resolveFloatingObjectRect({
        object: { ...object, floating: layout },
        pageSettings,
        contentLeft: 80,
        contentTop: 80,
        contentWidth: 640,
        paragraphTop: 300,
        lineTop: 320,
        anchorLeft: 80,
      }).y;

    const before = resolve(floating);
    // The toggle needs the currently resolved placement plus its reference
    // origins; without them the offset cannot be re-expressed (legacy path).
    const after = resolve(
      applyMoveWithText(floating, true, {
        top: before,
        paragraphTop: 300,
        pageTop: 0,
      }),
    );
    expect(before).toBeCloseTo(300, 9);
    expect(after).toBeCloseTo(before, 9);
  });
});

describe("OT-B07 rotated images keep their contour (fixed in OT-04)", () => {
  it("keeps the wrap polygon when the image is rotated", () => {
    const image: EditorImageRunData = {
      src: "asset:1",
      width: 100,
      height: 50,
      rotation: 45,
      wrapPolygon: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      floating: {
        type: "floating",
        wrap: "tight",
        positionH: { relativeFrom: "column", offset: 0 },
        positionV: { relativeFrom: "paragraph", offset: 0 },
      },
    };
    const fragment: EditorLayoutFragment = {
      paragraphId: "p1",
      runId: "r1",
      startOffset: 0,
      endOffset: 1,
      text: "\uFFFC",
      image,
      chars: [],
    };

    const exclusions = collectParagraphFloatingExclusions({
      fragments: [fragment],
      preliminaryLines: [],
      pageSettings,
      contentWidth: 640,
    });
    expect(exclusions).toHaveLength(1);
    expect(exclusions[0]!.polygon).toBeDefined();
    expect(exclusions[0]!.polygon!.length).toBeGreaterThanOrEqual(3);
  });
});
