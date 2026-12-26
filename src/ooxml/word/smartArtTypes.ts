/** SmartArt layout families recognized by Word. */
export type SmartArtLayout =
  | "orgChart"
  | "process"
  | "cycle"
  | "list"
  | "hierarchy"
  | "relationship"
  | "matrix"
  | "pyramid"
  | "unknown";

/** A SmartArt node (shape) in the diagram. */
export interface SmartArtNode {
  /** Unique node id within the diagram. */
  id: string;
  /** Optional text label for the node. */
  text?: string;
  /** Child node ids, in order. */
  children: string[];
  /** Parent node id, undefined for root. */
  parentId?: string;
  /** Whether the node is a placeholder (empty). */
  isPlaceholder?: boolean;
}

/** SmartArt diagram model. */
export interface SmartArtModel {
  /** Layout family (orgChart, process, cycle, list, hierarchy, ...). */
  layout: SmartArtLayout;
  /** All nodes keyed by id. */
  nodes: Map<string, SmartArtNode>;
  /** Root node ids (nodes without a parent). */
  roots: string[];
  /** Relationship id to the data part, for OPC resolution. */
  relationshipId?: string;
}
