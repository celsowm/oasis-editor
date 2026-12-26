/**
 * OX-022 SmartArt commands — editing operations on SmartArt diagrams.
 *
 * Structural operations act on authored SmartArt runs (nativeSmartArt kind).
 * Plain source-backed labels use a separate validated preservation intent.
 *
 * Mirrors the command structure in nativeChartData.ts.
 */

import type {
  EditorNativeSmartArtData,
  EditorParagraphNode,
  EditorState,
} from "@/core/model.js";
import type {
  SmartArtModel,
  SmartArtLayout,
  SmartArtPalette,
  SmartArtNode,
  SmartArtMoveDirection,
} from "@/ooxml/word/smartArtModel.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import {
  addSmartArtNode,
  demoteSmartArtNode,
  moveSmartArtNode,
  promoteSmartArtNode,
  removeSmartArtNode,
  setSmartArtLayout,
  setSmartArtNodeText,
} from "@/ooxml/word/smartArtModel.js";
import { isSmartArtPalette } from "@/ooxml/word/smartArtPalette.js";
import { getRunNativeSmartArt } from "@/core/model/runKind.js";
import {
  replaceAuthoredSmartArtData,
  replaceAuthoredSmartArtModel,
} from "@/core/commands/nativeSmartArtReplace.js";
import { setImportedSmartArtNodeText } from "./nativeSmartArtSourceText.js";
import { getSelectedAuthoredSmartArt } from "@/core/commands/nativeSmartArtSelection.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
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

/** Options for `addNativeSmartArtShape`. */
export interface AddSmartArtShapeOptions {
  /** Unique node id for the new shape. */
  id: string;
  /** Optional text label. */
  text?: string;
  /** Parent node id; undefined adds as root. */
  parentId?: string;
  /** Insert position among siblings; undefined appends. */
  insertAt?: number;
}

/** Options for `setNativeSmartArtNodeText`. */
export interface SetSmartArtNodeTextOptions {
  /** Node id to edit. */
  nodeId: string;
  /** New text; undefined removes the text. */
  text: string | undefined;
}

/** Options for `moveNativeSmartArtNode`. */
export interface MoveSmartArtNodeOptions {
  nodeId: string;
  direction: SmartArtMoveDirection;
}

/** Options for `setNativeSmartArtPalette`. */
export interface SetSmartArtPaletteOptions {
  palette: SmartArtPalette;
}

/** Options for `setNativeSmartArtLayout`. */
export interface SetSmartArtLayoutOptions {
  /** New layout family. */
  layout: SmartArtLayout;
}

/**
 * Add a new SmartArt shape (node) to the selected diagram.
 */
export function addNativeSmartArtShape(
  state: EditorState,
  options: AddSmartArtShapeOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  let next: SmartArtModel;
  try {
    next = addSmartArtNode(model, {
      id: options.id,
      text: options.text,
      parentId: options.parentId,
      insertAt: options.insertAt,
    });
  } catch {
    return state;
  }

  return replaceAuthoredSmartArtModel(state, selected, next);
}

/**
 * Set the text of a SmartArt node.
 */
export function setNativeSmartArtNodeText(
  state: EditorState,
  options: SetSmartArtNodeTextOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected)
    return typeof options.text === "string"
      ? setImportedSmartArtNodeText(state, options.nodeId, options.text)
      : state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  if (!model.nodes.has(options.nodeId)) return state;

  let next: SmartArtModel;
  try {
    next = setSmartArtNodeText(model, options.nodeId, options.text);
  } catch {
    return state;
  }

  return replaceAuthoredSmartArtModel(state, selected, next);
}

/**
 * Promote a SmartArt node (move up one level).
 */
export function promoteNativeSmartArtNode(
  state: EditorState,
  nodeId: string,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  if (!model.nodes.has(nodeId)) return state;

  let next: SmartArtModel;
  try {
    next = promoteSmartArtNode(model, nodeId);
  } catch {
    return state;
  }

  return replaceAuthoredSmartArtModel(state, selected, next);
}

/**
 * Demote a SmartArt node (move down one level, under previous sibling).
 */
export function demoteNativeSmartArtNode(
  state: EditorState,
  nodeId: string,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  if (!model.nodes.has(nodeId)) return state;

  let next: SmartArtModel;
  try {
    next = demoteSmartArtNode(model, nodeId);
  } catch {
    return state;
  }

  return replaceAuthoredSmartArtModel(state, selected, next);
}

/** Move the selected authored node within its sibling group in one transaction. */
export function moveNativeSmartArtNode(
  state: EditorState,
  options: MoveSmartArtNodeOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  try {
    const next = moveSmartArtNode(
      data.model,
      options?.nodeId,
      options?.direction,
    );
    return replaceAuthoredSmartArtModel(state, selected, next);
  } catch {
    return state;
  }
}

/**
 * Change the SmartArt layout family.
 */
export function setNativeSmartArtLayout(
  state: EditorState,
  options: SetSmartArtLayoutOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  if (model.layout === options.layout) return state;

  const next = setSmartArtLayout(model, options.layout);
  return replaceAuthoredSmartArtModel(state, selected, next);
}

/** Change the authored palette atomically; source diagrams retain their style. */
export function setNativeSmartArtPalette(
  state: EditorState,
  options: SetSmartArtPaletteOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected || !isSmartArtPalette(options?.palette)) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data || (data.model.palette ?? "blue") === options.palette) return state;
  const model = { ...data.model };
  if (options.palette === "blue") delete model.palette;
  else model.palette = options.palette;
  return replaceAuthoredSmartArtModel(state, selected, model);
}

/** Restore the default paint without changing geometry or node content. */
export function resetNativeSmartArtFormatting(state: EditorState): EditorState {
  return setNativeSmartArtPalette(state, { palette: "blue" });
}

/**
 * Remove a SmartArt node and all its descendants.
 */
export function removeNativeSmartArtNode(
  state: EditorState,
  nodeId: string,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (!selected) return state;
  const data = getRunNativeSmartArt(selected.run);
  if (!data) return state;
  const model: SmartArtModel = data.model;

  if (!model.nodes.has(nodeId)) return state;

  let next: SmartArtModel;
  try {
    next = removeSmartArtNode(model, nodeId);
  } catch {
    return state;
  }

  return replaceAuthoredSmartArtModel(state, selected, next);
}

// ---------------------------------------------------------------------------
// Insertion (mirrors nativeChart.ts)
// ---------------------------------------------------------------------------

const SMARTART_DEFAULT_WIDTH = 480;
const SMARTART_DEFAULT_HEIGHT = 288;
const SMARTART_MIN_WIDTH = 120;
const SMARTART_MIN_HEIGHT = 100;
const SMARTART_MAX_EXTENT = 4096;

const SMARTART_LAYOUT_FAMILIES: readonly SmartArtLayout[] = [
  "orgChart",
  "process",
  "cycle",
  "list",
  "hierarchy",
  "relationship",
  "matrix",
  "pyramid",
];

/** Options for `insertNativeSmartArtAtSelection`. */
export interface InsertNativeSmartArtOptions {
  layout?: string;
  width?: number;
  height?: number;
}

function normalizeSmartArtLayout(layout: string | undefined): SmartArtLayout {
  return SMARTART_LAYOUT_FAMILIES.includes(layout as SmartArtLayout)
    ? (layout as SmartArtLayout)
    : "orgChart";
}

function boundedSmartArtExtent(
  value: number | undefined,
  fallback: number,
  min: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(SMARTART_MAX_EXTENT, value!));
}

/**
 * Builds a default authored SmartArt model: one root with three child shapes.
 * The layout family is preserved so Word picks the right diagram rendering;
 * the node tree is a generic placeholder the user edits afterwards.
 */
export function createDefaultSmartArtModel(
  layout: SmartArtLayout,
): SmartArtModel {
  const nodes = new Map<string, SmartArtNode>();
  nodes.set("1", {
    id: "1",
    text: "Headings",
    children: ["2", "3", "4"],
  });
  nodes.set("2", {
    id: "2",
    text: "First",
    children: [],
    parentId: "1",
  });
  nodes.set("3", {
    id: "3",
    text: "Second",
    children: [],
    parentId: "1",
  });
  nodes.set("4", {
    id: "4",
    text: "Third",
    children: [],
    parentId: "1",
  });
  return { layout, nodes, roots: ["1"] };
}

export function createDefaultSmartArtData(
  options: InsertNativeSmartArtOptions = {},
): EditorNativeSmartArtData {
  const layout = normalizeSmartArtLayout(options.layout);
  return {
    width: boundedSmartArtExtent(
      options.width,
      SMARTART_DEFAULT_WIDTH,
      SMARTART_MIN_WIDTH,
    ),
    height: boundedSmartArtExtent(
      options.height,
      SMARTART_DEFAULT_HEIGHT,
      SMARTART_MIN_HEIGHT,
    ),
    model: createDefaultSmartArtModel(layout),
  };
}

/**
 * Insert a new authored inline SmartArt at the current selection, replacing
 * any selected range. The run is a normal editable object run (`\uFFFC` +
 * nativeSmartArt payload) rather than an opaque source fragment.
 */
export function insertNativeSmartArtAtSelection(
  state: EditorState,
  options: InsertNativeSmartArtOptions = {},
): EditorState {
  if (isDocumentTextLocked(state) || fieldSelectionProtected(state)) {
    return state;
  }
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state) {
    return state;
  }
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  const smartArt = createDefaultSmartArtData(options);
  const insertedRun = createEditorStyledRun(
    "\uFFFC",
    getStyleAtOffset(paragraph, offset),
    undefined,
    undefined,
    undefined,
    smartArt,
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

export interface ResizeNativeSmartArtOptions {
  width: number;
  height: number;
}

/** Resize the selected authored inline diagram, in CSS pixels, as a single
 * transaction. Rejected dimensions and unchanged values are no-ops. */
export function resizeSelectedNativeSmartArtTo(
  state: EditorState,
  size: ResizeNativeSmartArtOptions,
): EditorState {
  const selected = getSelectedAuthoredSmartArt(state);
  if (
    !selected ||
    selected.run.kind !== "nativeSmartArt" ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width < 1 ||
    size.height < 1 ||
    size.width > 4096 ||
    size.height > 4096
  )
    return state;
  const data = selected.run.nativeSmartArt;
  if (data.width === size.width && data.height === size.height) return state;
  return replaceAuthoredSmartArtData(state, selected, {
    ...data,
    width: size.width,
    height: size.height,
  });
}
