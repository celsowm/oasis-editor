import type {
  EditorState,
  EditorTextBoxData,
  EditorParagraphNode,
} from "@/core/model.js";
import { wrapPresetToFloating } from "./floatingLayout.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import {
  createEditorParagraph,
  createEditorStyledRun,
} from "@/core/editorState.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  getStyleAtOffset,
  insertRunsAtOffset,
} from "@/core/document/paragraphRuns.js";
import { cloneParagraph } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";
export * from "./shapeFillCommands.js";
export * from "./floatingAlignCommands.js";
export * from "./floatingReorderCommands.js";
export * from "./textBoxBodyCommands.js";
export * from "./textBoxLinks.js";

const SHAPE_DEFAULT_WIDTH = 150;
const SHAPE_DEFAULT_HEIGHT = 100;
const SHAPE_DEFAULT_FILL = "#4472C4";
const SHAPE_DEFAULT_BORDER_COLOR = "#2F528F";
const SHAPE_DEFAULT_BORDER_WIDTH_PT = 1;

function shapeColorsForDesign(state: EditorState): {
  fill: string;
  border: string;
} {
  switch (state.document.design?.effectsId) {
    case "flat":
      return { fill: "#e2e8f0", border: "#64748b" };
    case "intense":
      return { fill: "#0f766e", border: "#115e59" };
    case "moderate":
      return { fill: "#5b9bd5", border: "#2f75b5" };
    default:
      return { fill: SHAPE_DEFAULT_FILL, border: SHAPE_DEFAULT_BORDER_COLOR };
  }
}

function insertShapeDataAtSelection(
  state: EditorState,
  textBox: EditorTextBoxData,
): EditorState {
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);

  const insertedRun = createEditorStyledRun(
    "￼",
    getStyleAtOffset(paragraph, offset),
    undefined,
    textBox,
  );
  const nextParagraph = insertRunsAtOffset(paragraph, offset, [insertedRun]);
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : cloneParagraph(candidate),
  );

  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(nextParagraph, offset + 1)),
  );
}

/**
 * Inserts a basic shape (`wps:wsp` with preset geometry) at the current
 * selection. Modeled as an inline run carrying an {@link EditorTextBoxData}
 * with an empty paragraph body, floating "in front of text" by default — the
 * same anchoring Word applies to a freshly inserted shape.
 */
export function insertShapeAtSelection(
  state: EditorState,
  preset: string,
): EditorState {
  const shapeColors = shapeColorsForDesign(state);

  const textBox: EditorTextBoxData = {
    width: SHAPE_DEFAULT_WIDTH,
    height: SHAPE_DEFAULT_HEIGHT,
    blocks: [createEditorParagraph("")],
    shape: {
      preset,
      fill: shapeColors.fill,
      borderColor: shapeColors.border,
      borderWidthPt: SHAPE_DEFAULT_BORDER_WIDTH_PT,
    },
    floating: wrapPresetToFloating(undefined, "front"),
  };

  return insertShapeDataAtSelection(state, textBox);
}

export interface FreehandInkStroke {
  points: ReadonlyArray<{ x: number; y: number }>;
  closed?: boolean;
  tool?: "pen" | "pencil" | "highlighter";
  order?: number;
}

export interface InkShapeOptions {
  width?: number;
  height?: number;
  padding?: number;
  color?: string;
  widthPt?: number;
  tool?: "pen" | "pencil" | "highlighter";
  order?: number;
}

/**
 * Converts freehand ink strokes into an editable DrawingML freeform shape
 * (`a:custGeom` with the Word/WordCraft `Ink <tool> <id>` name convention).
 */
export function createInkShapeFromStrokes(
  strokes: readonly FreehandInkStroke[],
  options: InkShapeOptions = {},
): EditorTextBoxData | undefined {
  const usable = strokes.filter((stroke) => stroke.points.length > 0);
  if (usable.length === 0) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of usable) {
    for (const point of stroke.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  const padding = Math.max(0, options.padding ?? 0);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const width = Math.max(1, options.width ?? spanX + padding * 2);
  const height = Math.max(1, options.height ?? spanY + padding * 2);
  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);
  const scaleX = spanX > 0 ? innerWidth / spanX : 1;
  const scaleY = spanY > 0 ? innerHeight / spanY : 1;
  const tool =
    options.tool ?? usable.find((stroke) => stroke.tool)?.tool ?? "pen";
  const order =
    options.order ?? usable.find((stroke) => stroke.order !== undefined)?.order;
  return {
    width,
    height,
    blocks: [],
    floating: wrapPresetToFloating(undefined, "front"),
    shape: {
      borderColor: options.color ?? "#111827",
      borderWidthPt: options.widthPt ?? 2,
      borderCap: "round",
      borderJoin: "round",
      freeform: {
        width,
        height,
        ink: { tool, ...(order !== undefined ? { order } : {}) },
        paths: usable.map((stroke) => ({
          points: stroke.points.map((point) => ({
            x: padding + (point.x - minX) * scaleX,
            y: padding + (point.y - minY) * scaleY,
          })),
          ...(stroke.closed ? { closed: true } : {}),
          fill: false,
        })),
      },
    },
  };
}

export function insertInkShapeAtSelection(
  state: EditorState,
  strokes: readonly FreehandInkStroke[],
  options: InkShapeOptions = {},
): EditorState {
  const textBox = createInkShapeFromStrokes(strokes, options);
  return textBox ? insertShapeDataAtSelection(state, textBox) : state;
}
