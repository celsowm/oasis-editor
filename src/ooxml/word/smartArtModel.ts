/**
 * OX-022 SmartArt model — typed data model for drawingml diagram parts.
 *
 * Word stores SmartArt in related OPC parts:
 *   word/diagrams/data{N}.xml    — dataModel (nodes, text, connections)
 *   word/diagrams/layout{N}.xml  — layout definition
 *   word/diagrams/style{N}.xml   — style definition
 *   word/diagrams/colors{N}.xml  — color scheme
 *
 * This module parses the dataModel into a typed model and can serialize it
 * back. Editing (add node, promote/demote, change text) is supported;
 * layout/style/colors remain read-only references until separate slices.
 */

import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";

import {
  OASIS_LAYOUT_PREFIX,
  serializeDiagramData,
} from "./smartArtDiagramData.js";

const DG = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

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

const MAX_NODES = 1000;
const MAX_TEXT_LENGTH = 4096;

function parse(
  xml: string,
): ReturnType<DOMParser["parseFromString"]> | undefined {
  try {
    const document = new DOMParser().parseFromString(xml, "application/xml");
    return document.getElementsByTagName("parsererror").length > 0
      ? undefined
      : document;
  } catch {
    return undefined;
  }
}

function first(
  element: XmlElement | undefined,
  namespace: string,
  name: string,
): XmlElement | undefined {
  return element?.getElementsByTagNameNS(namespace, name)[0];
}

function textOf(element: XmlElement | undefined): string | undefined {
  const text = element?.textContent?.trim();
  return text && text.length <= MAX_TEXT_LENGTH ? text : undefined;
}

function attr(
  element: XmlElement | undefined,
  name: string,
): string | undefined {
  return element?.getAttribute(name) ?? undefined;
}

/**
 * Parse a SmartArt `data{N}.xml` part into a typed model.
 *
 * Returns `undefined` if the XML is not a valid diagram dataModel.
 */
export function parseSmartArtData(xml: string): SmartArtModel | undefined {
  const document = parse(xml);
  if (!document) return undefined;
  const root = document.documentElement as unknown as XmlElement | null;
  if (!root || root.namespaceURI !== DG || root.localName !== "dataModel") {
    return undefined;
  }

  const points = first(root, DG, "ptLst");
  if (
    points &&
    Array.from(points.childNodes).some(
      (child) =>
        child.nodeType === 1 && (child as XmlElement).hasAttribute("modelId"),
    )
  ) {
    return parseDiagramPoints(root, points);
  }

  const layoutAttr = attr(root, "layout") ?? attr(root, "layoutId");
  const layout = resolveLayout(layoutAttr);

  const nodes = new Map<string, SmartArtNode>();
  const pointNodes = Array.from(
    root.getElementsByTagNameNS(DG, "pt"),
  ) as unknown as XmlElement[];

  if (pointNodes.length > MAX_NODES) return undefined;

  for (const pt of pointNodes) {
    const id = attr(pt, "id");
    if (!id) continue;
    const t = textOf(first(pt, DG, "t"));
    const childrenEl = first(pt, DG, "children");
    const childIds: string[] = [];
    if (childrenEl) {
      for (const ch of Array.from(
        childrenEl.getElementsByTagNameNS(DG, "pt"),
      ) as unknown as XmlElement[]) {
        const childId = attr(ch, "id");
        if (childId) childIds.push(childId);
      }
    }
    // Determine parent by looking for this node id inside a parent's children
    let parentId: string | undefined;
    for (const other of pointNodes) {
      const ch = first(other, DG, "children");
      if (ch) {
        for (const c of Array.from(
          ch.getElementsByTagNameNS(DG, "pt"),
        ) as unknown as XmlElement[]) {
          if (attr(c, "id") === id) {
            parentId = attr(other, "id");
            break;
          }
        }
      }
      if (parentId) break;
    }

    nodes.set(id, {
      id,
      ...(t ? { text: t } : {}),
      children: childIds,
      ...(parentId ? { parentId } : {}),
    });
  }

  const roots: string[] = [];
  for (const node of nodes.values()) {
    if (!node.parentId) roots.push(node.id);
  }

  return {
    layout,
    nodes,
    roots,
  };
}

/** Parse actual ECMA-376 point/connection lists. Presentation and transition
 * points are not logical nodes. Reject inconsistent logical forests. */
function parseDiagramPoints(
  root: XmlElement,
  points: XmlElement,
): SmartArtModel | undefined {
  const nodes = new Map<string, SmartArtNode>();
  const documentIds = new Set<string>();
  let layout: SmartArtLayout = "unknown";
  const pointNodes = Array.from(points.childNodes).filter(
    (child): child is XmlElement =>
      child.nodeType === 1 &&
      (child as XmlElement).namespaceURI === DG &&
      (child as XmlElement).localName === "pt",
  );
  if (pointNodes.length > MAX_NODES * 10) return undefined;
  const seen = new Set<string>();
  for (const point of pointNodes) {
    const id = attr(point, "modelId");
    if (!id || seen.has(id)) return undefined;
    seen.add(id);
    const kind = attr(point, "type") || "node";
    const properties = first(point, DG, "prSet");
    if (kind === "doc") {
      documentIds.add(id);
      const layoutId = attr(properties, "loTypeId");
      layout = resolveLayout(
        layoutId?.startsWith(OASIS_LAYOUT_PREFIX)
          ? layoutId.slice(OASIS_LAYOUT_PREFIX.length)
          : layoutId,
      );
      continue;
    }
    if (kind !== "node" && kind !== "asst") continue;
    const body = first(point, DG, "t");
    const lines = Array.from(body?.getElementsByTagNameNS(A, "p") ?? []).map(
      (paragraph) =>
        Array.from(paragraph.getElementsByTagNameNS(A, "t"))
          .map((text) => text.textContent ?? "")
          .join(""),
    );
    const text = lines.join("\n");
    if (text.length > MAX_TEXT_LENGTH || nodes.size >= MAX_NODES)
      return undefined;
    nodes.set(id, {
      id,
      children: [],
      ...(text ? { text } : {}),
      ...(attr(properties, "phldr") === "1" ||
      attr(properties, "phldr") === "true"
        ? { isPlaceholder: true }
        : {}),
    });
  }
  if (documentIds.size !== 1) return undefined;
  const parented = new Set<string>();
  const connections = Array.from(
    first(root, DG, "cxnLst")?.getElementsByTagNameNS(DG, "cxn") ?? [],
  )
    .filter((edge) => (attr(edge, "type") || "parOf") === "parOf")
    .sort(
      (a, b) => Number(attr(a, "srcOrd") || 0) - Number(attr(b, "srcOrd") || 0),
    );
  const roots: string[] = [];
  for (const edge of connections) {
    const source = attr(edge, "srcId") ?? "";
    const destination = attr(edge, "destId") ?? "";
    const child = nodes.get(destination);
    if (!child || parented.has(destination)) return undefined;
    parented.add(destination);
    if (documentIds.has(source)) roots.push(destination);
    else {
      const parent = nodes.get(source);
      if (!parent) return undefined;
      parent.children.push(destination);
      child.parentId = source;
    }
  }
  const visited = new Set<string>();
  const queue = [...roots];
  while (queue.length) {
    const id = queue.pop()!;
    if (visited.has(id)) return undefined;
    visited.add(id);
    queue.push(...nodes.get(id)!.children);
  }
  if (visited.size !== nodes.size) return undefined;
  return { layout, nodes, roots };
}

function resolveLayout(value: string | undefined): SmartArtLayout {
  if (!value) return "unknown";
  const lower = value.toLowerCase();
  if (lower.includes("org")) return "orgChart";
  if (lower.includes("process")) return "process";
  if (lower.includes("cycle")) return "cycle";
  if (lower.includes("list")) return "list";
  if (lower.includes("relation")) return "relationship";
  if (lower.includes("matrix")) return "matrix";
  if (lower.includes("pyramid")) return "pyramid";
  if (lower.includes("hier")) return "hierarchy";
  return "unknown";
}

/**
 * Serialize a SmartArt model back to `data{N}.xml` DiagramML.
 */
export function serializeSmartArtData(model: SmartArtModel): string {
  return serializeDiagramData(model);
}

/**
 * Add a new node to the model as a child of `parentId` (or as a root if
 * `parentId` is undefined). Returns a new model with the node added.
 */
export function addSmartArtNode(
  model: SmartArtModel,
  options: {
    id: string;
    text?: string;
    parentId?: string;
    insertAt?: number; // position among siblings; undefined = append
  },
): SmartArtModel {
  const { id, text, parentId, insertAt } = options;

  if (model.nodes.has(id)) {
    throw new Error("duplicate-node-id");
  }
  if (parentId !== undefined && !model.nodes.has(parentId)) {
    throw new Error("unknown-parent-id");
  }
  if (model.nodes.size >= MAX_NODES) {
    throw new Error("node-limit-exceeded");
  }

  const nextNodes = new Map<string, SmartArtNode>();
  for (const [nodeId, node] of model.nodes) {
    nextNodes.set(nodeId, { ...node, children: [...node.children] });
  }

  const nextNode: SmartArtNode = {
    id,
    ...(text ? { text } : {}),
    children: [],
    ...(parentId ? { parentId } : {}),
  };
  nextNodes.set(id, nextNode);

  // Add this node to parent's children
  if (parentId !== undefined) {
    const parent = nextNodes.get(parentId)!;
    const nextChildren = [...parent.children];
    if (insertAt !== undefined) {
      nextChildren.splice(
        Math.max(0, Math.min(insertAt, nextChildren.length)),
        0,
        id,
      );
    } else {
      nextChildren.push(id);
    }
    parent.children = nextChildren;
  }

  const nextRoots =
    parentId === undefined ? [...model.roots, id] : [...model.roots];

  return {
    ...model,
    nodes: nextNodes,
    roots: nextRoots,
  };
}

/**
 * Remove a node and all its descendants from the model.
 */
export function removeSmartArtNode(
  model: SmartArtModel,
  nodeId: string,
): SmartArtModel {
  if (!model.nodes.has(nodeId)) {
    throw new Error("unknown-node-id");
  }

  // Collect all descendants (depth-first)
  const toRemove = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (toRemove.has(current)) continue;
    toRemove.add(current);
    const node = model.nodes.get(current);
    if (node) {
      for (const childId of node.children) {
        stack.push(childId);
      }
    }
  }

  const nextNodes = new Map<string, SmartArtNode>();
  for (const [id, node] of model.nodes) {
    if (toRemove.has(id)) continue;
    nextNodes.set(id, {
      ...node,
      children: node.children.filter((childId) => !toRemove.has(childId)),
    });
  }

  const nextRoots = model.roots.filter((id) => !toRemove.has(id));

  return {
    ...model,
    nodes: nextNodes,
    roots: nextRoots,
  };
}

/**
 * Set the text of a node. Returns a new model.
 */
export function setSmartArtNodeText(
  model: SmartArtModel,
  nodeId: string,
  text: string | undefined,
): SmartArtModel {
  const node = model.nodes.get(nodeId);
  if (!node) throw new Error("unknown-node-id");

  const nextNodes = new Map(model.nodes);
  const nextNode: SmartArtNode = { ...node };
  if (text === undefined || text === "") {
    delete nextNode.text;
  } else {
    nextNode.text = text;
  }
  nextNodes.set(nodeId, nextNode);

  return { ...model, nodes: nextNodes };
}

/**
 * Promote a node: move it up one level (becomes sibling of its parent).
 * Only valid for non-root nodes with a parent that has a parent.
 */
export function promoteSmartArtNode(
  model: SmartArtModel,
  nodeId: string,
): SmartArtModel {
  const node = model.nodes.get(nodeId);
  if (!node) throw new Error("unknown-node-id");
  if (!node.parentId) throw new Error("cannot-promote-root");

  const parent = model.nodes.get(node.parentId);
  if (!parent || !parent.parentId) {
    throw new Error("cannot-promote-to-root-sibling");
  }

  const grandParent = model.nodes.get(parent.parentId)!;
  const nextNodes = new Map<string, SmartArtNode>();
  for (const [id, n] of model.nodes) {
    nextNodes.set(id, { ...n, children: [...n.children] });
  }

  // Remove node from parent's children
  const parentNode = nextNodes.get(parent.id)!;
  parentNode.children = parentNode.children.filter((id) => id !== nodeId);

  // Insert node into grandparent's children, right after parent
  const grandParentNode = nextNodes.get(grandParent.id)!;
  const grandChildren = [...grandParentNode.children];
  const parentIndex = grandChildren.indexOf(parent.id);
  const insertAt = parentIndex >= 0 ? parentIndex + 1 : grandChildren.length;
  grandChildren.splice(insertAt, 0, nodeId);
  grandParentNode.children = grandChildren;

  // Update node's parent to grandparent
  const nextNode: SmartArtNode = { ...node, parentId: parent.parentId };
  nextNodes.set(nodeId, nextNode);

  return { ...model, nodes: nextNodes };
}

/**
 * Demote a node: move it down one level (becomes child of its previous sibling).
 * Only valid if the node has a previous sibling in the same parent.
 */
export function demoteSmartArtNode(
  model: SmartArtModel,
  nodeId: string,
): SmartArtModel {
  const node = model.nodes.get(nodeId);
  if (!node) throw new Error("unknown-node-id");
  if (!node.parentId) throw new Error("cannot-demote-root");

  const parent = model.nodes.get(node.parentId);
  if (!parent) throw new Error("unknown-parent-id");

  const siblingIndex = parent.children.indexOf(nodeId);
  if (siblingIndex <= 0) {
    throw new Error("no-previous-sibling-to-demote-under");
  }

  const previousSiblingId = parent.children[siblingIndex - 1];
  const previousSibling = model.nodes.get(previousSiblingId);
  if (!previousSibling) throw new Error("unknown-sibling-id");

  const nextNodes = new Map<string, SmartArtNode>();
  for (const [id, n] of model.nodes) {
    nextNodes.set(id, { ...n, children: [...n.children] });
  }

  // Remove node from parent's children
  const parentNode = nextNodes.get(parent.id)!;
  parentNode.children = parentNode.children.filter((id) => id !== nodeId);

  // Add node as first child of previous sibling
  const previousSiblingNode = nextNodes.get(previousSiblingId)!;
  previousSiblingNode.children = [...previousSiblingNode.children, nodeId];

  // Update node's parent
  const nextNode: SmartArtNode = { ...node, parentId: previousSiblingId };
  nextNodes.set(nodeId, nextNode);

  return { ...model, nodes: nextNodes };
}

/**
 * Change the layout family of the diagram.
 */
export function setSmartArtLayout(
  model: SmartArtModel,
  layout: SmartArtLayout,
): SmartArtModel {
  return { ...model, layout };
}
