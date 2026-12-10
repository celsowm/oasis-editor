/**
 * OT-03 rotation-aware resize wiring: the solver reports a page-space center
 * shift, and the commands convert it to the unrotated top-left offsets so the
 * opposite handle stays fixed for rotated frames.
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
import { EMU_PER_PX } from "@/core/units.js";
import { resizeSelectedImage } from "@/core/commands/image.js";
import { resizeSelectedTextBox } from "@/core/commands/textBox.js";
import { resizeFrame } from "@/core/geometry/objectResize.js";
import {
  handlePagePoint,
  type ObjectFrame,
} from "@/core/geometry/objectTransform.js";
import { resolveFloatingObjectRect } from "@/layoutProjection/floatingObjects.js";

const contentLeft = 80;
const contentTop = 80;
const paragraphTop = 300;
const anchorLeft = 80;
const contentWidth = 640;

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

function floatingAt(x: number, y: number) {
  return {
    type: "floating" as const,
    wrap: "square" as const,
    positionH: {
      relativeFrom: "column" as const,
      offset: (x - contentLeft) * EMU_PER_PX,
    },
    positionV: {
      relativeFrom: "paragraph" as const,
      offset: (y - paragraphTop) * EMU_PER_PX,
    },
  };
}

function buildTextBoxState(
  width: number,
  height: number,
  x: number,
  y: number,
  rotation = 0,
): EditorState {
  const textBox: EditorTextBoxData = {
    width,
    height,
    blocks: [],
    floating: floatingAt(x, y),
    rotation: rotation === 0 ? undefined : rotation,
  };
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

function buildImageState(
  width: number,
  height: number,
  x: number,
  y: number,
  rotation = 0,
): EditorState {
  const image: EditorImageRunData = {
    src: "asset:1",
    width,
    height,
    floating: floatingAt(x, y),
    rotation: rotation === 0 ? undefined : rotation,
  };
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

function textBoxOf(state: EditorState): EditorTextBoxData {
  return getRunTextBox(getParagraphs(state)[0]!.runs[0]!)!;
}

function imageOf(state: EditorState): EditorImageRunData {
  return getRunImage(getParagraphs(state)[0]!.runs[0]!)!;
}

function frameOf(
  object: {
    width: number;
    height: number;
    floating?: unknown;
    rotation?: number;
  },
  resolved: { x: number; y: number; width: number; height: number },
): ObjectFrame {
  return {
    center: {
      x: resolved.x + resolved.width / 2,
      y: resolved.y + resolved.height / 2,
    },
    width: resolved.width,
    height: resolved.height,
    rotationDeg: object.rotation ?? 0,
  };
}

function resolvedFor(object: {
  width: number;
  height: number;
  floating?: unknown;
  rotation?: number;
}): ReturnType<typeof resolveFloatingObjectRect> {
  return resolveFloatingObjectRect({
    object: {
      width: object.width,
      height: object.height,
      floating: object.floating as never,
    },
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    lineTop: paragraphTop,
    anchorLeft,
  });
}

/** Opposite handle midpoint must not move when resizing from `direction`. */
function expectOppositeFeatureFixed(
  before: ObjectFrame,
  after: ObjectFrame,
  opposite: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w",
): void {
  const beforePoint = handlePagePoint(before, opposite);
  const afterPoint = handlePagePoint(after, opposite);
  expect(afterPoint.x).toBeCloseTo(beforePoint.x, 6);
  expect(afterPoint.y).toBeCloseTo(beforePoint.y, 6);
}

describe("rotation-aware resize of floating text boxes", () => {
  it("keeps the opposite edge fixed for an unrotated east drag", () => {
    const before = textBoxOf(buildTextBoxState(200, 100, 120, 320));
    const beforeFrame = frameOf(before, resolvedFor(before));
    const next = resizeSelectedTextBox(
      buildTextBoxState(200, 100, 120, 320),
      260,
      100,
      { handleDirection: "e" },
    );
    const after = textBoxOf(next);
    expect(after.width).toBe(260);
    expectOppositeFeatureFixed(
      beforeFrame,
      frameOf(after, resolvedFor(after)),
      "w",
    );
  });

  it("keeps the opposite edge fixed for a 90°-rotated east drag", () => {
    const state = buildTextBoxState(200, 100, 120, 320, 90);
    const before = textBoxOf(state);
    const beforeFrame = frameOf(before, resolvedFor(before));

    // A 90° frame grows in local +x when the pointer moves down the page.
    const solved = resizeFrame(
      {
        center: { x: 0, y: 0 },
        width: 200,
        height: 100,
        rotationDeg: 90,
      },
      { handle: "e", deltaPage: { x: 0, y: 30 } },
    );
    expect(solved.width).toBeCloseTo(230, 9);
    expect(solved.height).toBeCloseTo(100, 9);

    const next = resizeSelectedTextBox(state, 230, 100, {
      handleDirection: "e",
      centerShift: solved.center,
    });
    const after = textBoxOf(next);
    expect(after.width).toBeCloseTo(230, 9);
    expectOppositeFeatureFixed(
      beforeFrame,
      frameOf(after, resolvedFor(after)),
      "w",
    );
  });

  it("keeps the opposite edge fixed for a 45°-rotated north drag", () => {
    const state = buildTextBoxState(200, 100, 120, 320, 45);
    const before = textBoxOf(state);
    const beforeFrame = frameOf(before, resolvedFor(before));
    const solved = resizeFrame(
      {
        center: { x: 0, y: 0 },
        width: 200,
        height: 100,
        rotationDeg: 45,
      },
      // Page-space delta whose local projection is purely -y (20 px).
      {
        handle: "n",
        deltaPage: { x: 20 / Math.SQRT2, y: -20 / Math.SQRT2 },
      },
    );
    expect(solved.height).toBeCloseTo(120, 6);

    const next = resizeSelectedTextBox(state, solved.width, solved.height, {
      handleDirection: "n",
      centerShift: solved.center,
    });
    const after = textBoxOf(next);
    expectOppositeFeatureFixed(
      beforeFrame,
      frameOf(after, resolvedFor(after)),
      "s",
    );
  });

  it("leaves aligned axes anchored", () => {
    const state = buildTextBoxState(200, 100, 120, 320, 90);
    const next = resizeSelectedTextBox(state, 230, 100, {
      handleDirection: "e",
      centerShift: { x: 0, y: 15 },
    });
    // Default offsets are not aligned, so both axes moved; this guards the
    // helper contract rather than an aligned layout fixture.
    const floating = textBoxOf(next).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(
      (120 - contentLeft) * EMU_PER_PX - 15 * EMU_PER_PX,
      3,
    );
    expect(floating.positionV?.offset).toBeCloseTo(
      (320 - paragraphTop) * EMU_PER_PX + 15 * EMU_PER_PX,
      3,
    );
  });
});

describe("rotation-aware resize of floating text boxes (repeated)", () => {
  it("keeps the top-left fixed across repeated live applications", () => {
    const first = resizeSelectedTextBox(
      buildTextBoxState(200, 100, 120, 320),
      240,
      120,
      {
        handleDirection: "se",
        centerShift: { x: 20, y: 10 },
        widthDelta: 40,
        heightDelta: 20,
      },
    );
    const second = resizeSelectedTextBox(first, 260, 140, {
      handleDirection: "se",
      centerShift: { x: 30, y: 20 },
      widthDelta: 60,
      heightDelta: 40,
    });
    const floating = textBoxOf(second).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(
      (120 - contentLeft) * EMU_PER_PX,
      6,
    );
    expect(floating.positionV?.offset).toBeCloseTo(
      (320 - paragraphTop) * EMU_PER_PX,
      6,
    );
    expect(textBoxOf(second)).toMatchObject({ width: 260, height: 140 });
  });
});

describe("rotation-aware resize of floating images", () => {
  it("keeps the opposite edge fixed for an unrotated west drag", () => {
    const before = imageOf(buildImageState(200, 100, 120, 320));
    const beforeFrame = frameOf(before, resolvedFor(before));
    const next = resizeSelectedImage(
      buildImageState(200, 100, 120, 320),
      260,
      100,
      { handleDirection: "w" },
    );
    const after = imageOf(next);
    expect(after.width).toBe(260);
    expectOppositeFeatureFixed(
      beforeFrame,
      frameOf(after, resolvedFor(after)),
      "e",
    );
  });

  it("keeps the opposite corner fixed for a 90°-rotated southeast drag", () => {
    const state = buildImageState(200, 100, 120, 320, 90);
    const before = imageOf(state);
    const beforeFrame = frameOf(before, resolvedFor(before));
    const solved = resizeFrame(
      {
        center: { x: 0, y: 0 },
        width: 200,
        height: 100,
        rotationDeg: 90,
      },
      { handle: "se", deltaPage: { x: -30, y: 40 } },
    );

    const next = resizeSelectedImage(state, solved.width, solved.height, {
      handleDirection: "se",
      centerShift: solved.center,
    });
    const after = imageOf(next);
    expectOppositeFeatureFixed(
      beforeFrame,
      frameOf(after, resolvedFor(after)),
      "nw",
    );
    // Rotation is untouched by a resize.
    expect(after.rotation).toBe(90);
  });

  it("keeps the top-left fixed across repeated live applications", () => {
    // A resize session re-applies an absolute size on every pointer move. The
    // offset conversion therefore needs the total delta since pointer-down;
    // deriving it from the already-resized image shifted the frame right/down
    // on each move (observed as a ~45 px drift in the browser).
    const first = resizeSelectedImage(
      buildImageState(200, 100, 120, 320),
      240,
      120,
      {
        handleDirection: "se",
        centerShift: { x: 20, y: 10 },
        widthDelta: 40,
        heightDelta: 20,
      },
    );
    const second = resizeSelectedImage(first, 260, 140, {
      handleDirection: "se",
      centerShift: { x: 30, y: 20 },
      widthDelta: 60,
      heightDelta: 40,
    });
    const floating = imageOf(second).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(
      (120 - contentLeft) * EMU_PER_PX,
      6,
    );
    expect(floating.positionV?.offset).toBeCloseTo(
      (320 - paragraphTop) * EMU_PER_PX,
      6,
    );
    expect(imageOf(second)).toMatchObject({ width: 260, height: 140 });
  });

  it("keeps unrotated offsets stable for the default southeast handle", () => {
    const next = resizeSelectedImage(
      buildImageState(200, 100, 120, 320),
      260,
      130,
    );
    const floating = imageOf(next).floating!;
    expect(floating.positionH?.offset).toBeCloseTo(
      (120 - contentLeft) * EMU_PER_PX,
      6,
    );
    expect(floating.positionV?.offset).toBeCloseTo(
      (320 - paragraphTop) * EMU_PER_PX,
      6,
    );
  });
});
