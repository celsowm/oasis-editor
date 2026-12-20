/**
 * OX-022 SmartArt commands — editing operations on SmartArt diagrams.
 *
 * Operates on authored SmartArt runs (nativeSmartArt kind). Source-backed
 * SmartArt remains read-only until a separate editing path exists.
 *
 * Mirrors the command structure in nativeChartData.ts.
 */

import type { EditorState } from "@/core/model.js";
import type {
  SmartArtModel,
  SmartArtLayout,
} from "@/ooxml/word/smartArtModel.js";
import {
  addSmartArtNode,
  demoteSmartArtNode,
  promoteSmartArtNode,
  removeSmartArtNode,
  setSmartArtLayout,
  setSmartArtNodeText,
} from "@/ooxml/word/smartArtModel.js";
import { getRunNativeSmartArt } from "@/core/model/runKind.js";
import { replaceAuthoredSmartArtModel } from "@/core/commands/nativeSmartArtReplace.js";
import { getSelectedAuthoredSmartArt } from "@/core/commands/nativeSmartArtSelection.js";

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
  if (!selected) return state;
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
