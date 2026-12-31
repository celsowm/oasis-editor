import type {
  EditorBlockNode,
  EditorBookmarkAnchor,
  EditorParagraphNode,
  EditorTableNode,
} from "@/core/model.js";
import { getParagraphText } from "@/core/model.js";
import type {
  ResolutionContext,
  AnchorRelocation,
  ParagraphOffsetTransform,
} from "./trackedRevisionContext.js";

export function collectParagraphsDeep(
  blocks: EditorBlockNode[],
): EditorParagraphNode[] {
  const paragraphs: EditorParagraphNode[] = [];
  const collectBlocks = (story: EditorBlockNode[]): void => {
    for (const block of story) {
      if (block.type === "paragraph") {
        paragraphs.push(block);
        for (const run of block.runs) {
          if (run.kind === "textBox") collectBlocks(run.textBox.blocks);
        }
        continue;
      }
      for (const row of block.rows) {
        for (const cell of row.cells) collectBlocks(cell.blocks);
      }
    }
  };
  collectBlocks(blocks);
  return paragraphs;
}

export function recordRemovedParagraphRelocations(
  before: EditorTableNode,
  after: EditorTableNode,
  context: ResolutionContext,
): void {
  const oldParagraphs = collectParagraphsDeep([before]);
  const newParagraphs = collectParagraphsDeep([after]);
  const newById = new Map(
    newParagraphs.map((paragraph) => [paragraph.id, paragraph]),
  );

  // Keep the closest surviving predecessor, or the first successor when
  // the removed content starts the table. Each paragraph is visited once.
  const first = oldParagraphs.find((paragraph) => newById.has(paragraph.id));
  let target: AnchorRelocation | null = first
    ? { paragraphId: first.id, offset: 0 }
    : null;
  let previous: EditorParagraphNode | undefined;
  for (const paragraph of oldParagraphs) {
    const survivor = newById.get(paragraph.id);
    if (survivor) {
      previous = survivor;
    } else if (!context.paragraphRelocations.has(paragraph.id)) {
      if (previous) {
        target = {
          paragraphId: previous.id,
          offset: getParagraphText(previous).length,
        };
        previous = undefined;
      }
      context.paragraphRelocations.set(paragraph.id, target);
    }
  }
}

function mapParagraphOffset(
  transform: ParagraphOffsetTransform,
  offset: number,
): number {
  const clamped = Math.max(0, Math.min(offset, transform.oldLength));
  for (const segment of transform.segments) {
    if (clamped > segment.oldEnd) continue;
    if (!segment.kept) return segment.newStart;
    return segment.newStart + Math.max(0, clamped - segment.oldStart);
  }
  return transform.newLength;
}

function transformAnchor<T extends { paragraphId: string; offset: number }>(
  anchor: T | undefined,
  transforms: Map<string, ParagraphOffsetTransform>,
  relocations: Map<string, AnchorRelocation | null>,
): T | undefined {
  if (!anchor) return undefined;

  let paragraphId = anchor.paragraphId;
  let offset = anchor.offset;
  const seen = new Set<string>();
  for (;;) {
    const transform = transforms.get(paragraphId);
    if (transform) offset = mapParagraphOffset(transform, offset);
    if (!relocations.has(paragraphId)) break;
    if (seen.has(paragraphId)) return undefined;
    seen.add(paragraphId);
    const relocation = relocations.get(paragraphId);
    if (!relocation) return undefined;
    paragraphId = relocation.paragraphId;
    offset = relocation.preserveOffset
      ? offset + relocation.offset
      : relocation.offset;
  }

  return paragraphId === anchor.paragraphId && offset === anchor.offset
    ? anchor
    : { ...anchor, paragraphId, offset };
}

interface AnchoredRange {
  start?: EditorBookmarkAnchor;
  end?: EditorBookmarkAnchor;
}

export function transformAnchors<T extends AnchoredRange>(
  registry: { items: Record<string, T>; order: string[] } | undefined,
  {
    paragraphOffsetTransforms: transforms,
    paragraphRelocations: relocations,
  }: ResolutionContext,
): { items: Record<string, T>; order: string[] } | undefined {
  if (!registry || (transforms.size === 0 && relocations.size === 0))
    return registry;
  let changed = false;
  const items = { ...registry.items };
  const order: string[] = [];
  for (const id of registry.order) {
    const range = registry.items[id];
    if (!range) continue;
    const mappedStart = transformAnchor(range.start, transforms, relocations);
    const mappedEnd = transformAnchor(range.end, transforms, relocations);
    const start = mappedStart ?? (range.start ? mappedEnd : undefined);
    const end = mappedEnd ?? (range.end ? mappedStart : undefined);
    if (!start && !end) {
      delete items[id];
      changed = true;
      continue;
    }
    order.push(id);
    if (start !== range.start || end !== range.end) {
      items[id] = { ...range, start, end };
      changed = true;
    }
  }
  return changed ? { ...registry, items, order } : registry;
}
