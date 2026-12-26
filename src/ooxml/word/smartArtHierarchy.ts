/** Ordered forest operations for authored SmartArt. No UI, XML or layout dependencies. */
import type { SmartArtModel, SmartArtNode } from "./smartArtTypes.js";

export type SmartArtMoveDirection = "up" | "down";

export interface SmartArtOutlineEntry {
  node: SmartArtNode;
  depth: number;
}

/** The semantic order is root/child order, never Map insertion order.
 * Detect duplicates, cycles, orphans, and inconsistent back-references. */
export function orderedSmartArtNodes(
  model: SmartArtModel,
): SmartArtOutlineEntry[] {
  const result: SmartArtOutlineEntry[] = [];
  const seen = new Set<string>();
  const stack = model.roots
    .map((id) => ({ id, depth: 0, parentId: undefined as string | undefined }))
    .reverse();
  while (stack.length) {
    const { id, depth, parentId } = stack.pop()!;
    const node = model.nodes.get(id);
    if (!node || node.id !== id || node.parentId !== parentId || seen.has(id))
      throw Error("Invalid SmartArt tree");
    seen.add(id);
    result.push({ node, depth });
    for (let i = node.children.length - 1; i >= 0; i--)
      stack.push({ id: node.children[i]!, depth: depth + 1, parentId: id });
  }
  if (seen.size !== model.nodes.size) throw Error("Disconnected SmartArt tree");
  return result;
}

interface SiblingPosition {
  node: SmartArtNode;
  siblings: readonly string[];
  index: number;
}

function siblingPosition(
  model: SmartArtModel,
  id: string,
): SiblingPosition | undefined {
  const node = model.nodes.get(id);
  if (!node || node.id !== id) return;
  const siblings =
    node.parentId === undefined
      ? model.roots
      : model.nodes.get(node.parentId)?.children;
  const index = siblings?.indexOf(id) ?? -1;
  if (!siblings || index < 0 || siblings.lastIndexOf(id) !== index) return;
  return { node, siblings, index };
}

export function canPromoteSmartArtNode(
  model: SmartArtModel,
  id: string,
): boolean {
  const position = siblingPosition(model, id);
  const parentId = position?.node.parentId;
  return parentId !== undefined && !!siblingPosition(model, parentId);
}

export function canDemoteSmartArtNode(
  model: SmartArtModel,
  id: string,
): boolean {
  const position = siblingPosition(model, id);
  if (!position || position.index === 0) return false;
  const previous = model.nodes.get(position.siblings[position.index - 1]!);
  return (
    !!previous &&
    previous.parentId === position.node.parentId &&
    !previous.children.includes(id)
  );
}

export function canMoveSmartArtNode(
  model: SmartArtModel,
  id: string,
  direction: SmartArtMoveDirection,
): boolean {
  const position = siblingPosition(model, id);
  if (!position) return false;
  return direction === "up"
    ? position.index > 0
    : direction === "down"
      ? position.index < position.siblings.length - 1
      : false;
}

function withSiblingOrder(
  model: SmartArtModel,
  nodes: Map<string, SmartArtNode>,
  parentId: string | undefined,
  siblings: string[],
): string[] {
  if (parentId === undefined) return siblings;
  const parent = nodes.get(parentId)!;
  nodes.set(parentId, { ...parent, children: siblings });
  return model.roots;
}

/** Promote after the parent, including promotion to the root list. */
export function promoteSmartArtNode(
  model: SmartArtModel,
  id: string,
): SmartArtModel {
  const node = model.nodes.get(id);
  if (!node) throw Error("unknown-node-id");
  if (node.parentId === undefined) throw Error("cannot-promote-root");
  if (!canPromoteSmartArtNode(model, id))
    throw Error("invalid-smartart-hierarchy");
  const current = siblingPosition(model, id)!;
  const parent = siblingPosition(model, node.parentId)!;
  const nodes = new Map(model.nodes);
  withSiblingOrder(
    model,
    nodes,
    node.parentId,
    current.siblings.filter((sibling) => sibling !== id),
  );
  const siblings = [...parent.siblings];
  siblings.splice(parent.index + 1, 0, id);
  const roots = withSiblingOrder(model, nodes, parent.node.parentId, siblings);
  const promoted = { ...node };
  if (parent.node.parentId === undefined) delete promoted.parentId;
  else promoted.parentId = parent.node.parentId;
  nodes.set(id, promoted);
  return { ...model, nodes, roots };
}

/** Demote under the previous sibling (including a previous root), appending
 * to its existing children without changing any descendants of the moved node. */
export function demoteSmartArtNode(
  model: SmartArtModel,
  id: string,
): SmartArtModel {
  if (!model.nodes.has(id)) throw Error("unknown-node-id");
  if (!canDemoteSmartArtNode(model, id))
    throw Error("no-previous-sibling-to-demote-under");
  const { node, siblings, index } = siblingPosition(model, id)!;
  const previous = model.nodes.get(siblings[index - 1]!)!;
  const nodes = new Map(model.nodes);
  const roots = withSiblingOrder(
    model,
    nodes,
    node.parentId,
    siblings.filter((sibling) => sibling !== id),
  );
  nodes.set(previous.id, { ...previous, children: [...previous.children, id] });
  nodes.set(id, { ...node, parentId: previous.id });
  return { ...model, nodes, roots };
}

/** Move one slot within the current sibling group. The subtree stays intact. */
export function moveSmartArtNode(
  model: SmartArtModel,
  id: string,
  direction: SmartArtMoveDirection,
): SmartArtModel {
  if (!canMoveSmartArtNode(model, id, direction))
    throw Error("cannot-move-smartart-node");
  const { node, siblings, index } = siblingPosition(model, id)!;
  const order = [...siblings];
  const target = index + (direction === "up" ? -1 : 1);
  [order[index], order[target]] = [order[target]!, order[index]!];
  const nodes = new Map(model.nodes);
  const roots = withSiblingOrder(model, nodes, node.parentId, order);
  return { ...model, nodes, roots };
}
