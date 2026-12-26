import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";

/**
 * Placement contract for SmartArt diagram anchors.
 */
export type SmartArtWrap = "square" | "topAndBottom" | "front" | "behind";

export interface SmartArtAnchorPlacement {
  horizontal: "column" | "page" | "margin";
  vertical: "paragraph" | "page" | "margin";
  x: number;
  y: number;
  wrap: SmartArtWrap;
  relativeHeight: number;
  distances: { top: number; right: number; bottom: number; left: number };
  locked: boolean;
  allowOverlap: boolean;
}

/**
 * Authored inline native SmartArt stored directly in the editor model. Unlike
 * an opaque source-backed SmartArt, its dimensions and cached diagram model
 * are owned by Oasis and serialized into new DiagramML parts on DOCX export.
 */
export interface EditorNativeSmartArtData {
  /** Inline drawing width in CSS pixels (`wp:extent/@cx`, originally EMU). */
  width: number;
  /** Inline drawing height in CSS pixels (`wp:extent/@cy`, originally EMU). */
  height: number;
  /** Typed SmartArt model (layout, nodes, relationships). */
  model: SmartArtModel;
}

/** Plain label edits staged against one exact imported diagram occurrence.
 * XML parts, relationship IDs and edited byte strings are always derived. */
export interface SmartArtSourceTextEdit {
  readonly nodeId: string;
  readonly text: string;
}
export interface SmartArtSourceTextIntent {
  readonly ownerPath: string;
  readonly ordinal: number;
  readonly signature: string;
  readonly paragraphId: string;
  readonly runId: string;
  readonly edits: readonly SmartArtSourceTextEdit[];
}
