import type {
  EditorBlockNode,
  EditorDocument,
  EditorDocxSourcePackage,
} from "@/core/model.js";
import { getEditorParagraphOoxmlAttributes } from "@/ooxml/word/sourceFragments.js";
import { hashDocxPartBytes } from "./rebuiltPartHashes.js";

export function hashChunkBlocks(blocks: EditorBlockNode[]): string {
  return hashDocxPartBytes(new TextEncoder().encode(JSON.stringify(blocks)));
}

// Keep the original wrapper for an unchanged chunk. If its content was
// edited or removed, emit the current blocks and suppress that wrapper.
export function prepareAlternativeChunks(
  document: EditorDocument,
  source: EditorDocxSourcePackage,
): { projection: EditorDocument; expandedIds: ReadonlySet<string> } {
  const expandedIds = new Set<string>();
  if (!source.bodyChunks?.length) return { projection: document, expandedIds };
  const sections = document.sections ?? [];
  const omitted = new Set(source.bodyChunks.flatMap((chunk) => chunk.blockIds));
  // A wrapper can only be restored reliably when the next original paragraph
  // still has its Word identity. Otherwise serialize the current body in order.
  for (const chunk of source.bodyChunks) {
    const section = sections.find((item) =>
      item.blocks.some((block) => block.id === chunk.blockIds[0]),
    );
    const start =
      section?.blocks.findIndex((block) => block.id === chunk.blockIds[0]) ??
      -1;
    const end = start + chunk.blockIds.length;
    const blocks = section?.blocks.slice(start, end);
    const anchor = section?.blocks
      .slice(end)
      .find((block) => !omitted.has(block.id));
    if (
      !blocks ||
      hashChunkBlocks(blocks) !== chunk.hash ||
      anchor?.type !== "paragraph" ||
      anchor.id !== chunk.nextBlockId ||
      !/\bparaId=/.test(getEditorParagraphOoxmlAttributes(anchor) ?? "")
    ) {
      return {
        projection: document,
        expandedIds: new Set(
          source.bodyChunks.map((item) => item.relationshipId),
        ),
      };
    }
  }
  const projection = {
    ...document,
    sections: sections.map((section) => ({
      ...section,
      blocks: section.blocks.filter((block) => !omitted.has(block.id)),
    })),
  };
  return { projection, expandedIds };
}
