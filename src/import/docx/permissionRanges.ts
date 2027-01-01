/**
 * Extracts transient `__importedPermission` markers into the document-level
 * {@link EditorPermissionRanges} registry, then strips the zero-length marker
 * runs from the paragraphs.
 *
 * Mirrors WordCraft's permission-range model: markers pair by DOCX `w:id` with
 * a LIFO stack (so nested/duplicate IDs close the latest open range), and a
 * range left open runs to the end of its story for enforcement while keeping
 * its open form on export.
 */
import type {
  EditorBlockNode,
  EditorPermissionRange,
  EditorPermissionRangeAnchor,
  EditorPermissionRanges,
  EditorSection,
  EditorTextRun,
} from "@/core/model.js";
import {
  createEditorPermissionRangeId,
  createEditorRun,
} from "@/core/editorState.js";
import type { ImportedPermissionMarker } from "./runs/types.js";

type RunWithPermission = EditorTextRun & {
  __importedPermission?: ImportedPermissionMarker;
};

interface CollectedBoundary {
  marker: ImportedPermissionMarker;
  anchor: EditorPermissionRangeAnchor;
}

function collectFromBlock(
  block: EditorBlockNode,
  out: CollectedBoundary[],
  seqRef: { value: number },
): void {
  if (block.type === "paragraph") {
    let offset = 0;
    const kept: EditorTextRun[] = [];
    for (const run of block.runs) {
      const marker = (run as RunWithPermission).__importedPermission;
      if (marker) {
        out.push({
          marker,
          anchor: {
            paragraphId: block.id,
            offset,
            seq: seqRef.value,
          },
        });
        seqRef.value += 1;
        continue;
      }
      offset += run.text.length;
      kept.push(run);
    }
    if (kept.length !== block.runs.length) {
      block.runs = kept.length > 0 ? kept : [createEditorRun("")];
    }
    for (const run of block.runs) {
      if (run.kind === "textBox") {
        for (const child of run.textBox.blocks) {
          collectFromBlock(child, out, seqRef);
        }
      }
    }
    return;
  }
  for (const row of block.rows) {
    for (const cell of row.cells) {
      for (const child of cell.blocks) {
        collectFromBlock(child, out, seqRef);
      }
    }
  }
}

/**
 * Walk all stories in the imported sections, collect permission-range
 * boundaries, pair them by DOCX id (latest open range closes first), and return
 * the registry (or `undefined` when there are none). Mutates the paragraphs in
 * place to remove the transient marker runs.
 */
export function extractPermissionRangesFromSections(
  sections: EditorSection[],
  extraStories: readonly (EditorBlockNode[] | undefined)[] = [],
): EditorPermissionRanges | undefined {
  const boundaries: CollectedBoundary[] = [];
  const seqRef = { value: 0 };
  const visit = (blocks: EditorBlockNode[] | undefined): void => {
    blocks?.forEach((block): void =>
      collectFromBlock(block, boundaries, seqRef),
    );
  };

  for (const section of sections) {
    visit(section.blocks);
    visit(section.header);
    visit(section.firstPageHeader);
    visit(section.evenPageHeader);
    visit(section.footer);
    visit(section.firstPageFooter);
    visit(section.evenPageFooter);
  }
  for (const story of extraStories) visit(story);

  const items: Record<string, EditorPermissionRange> = {};
  const order: string[] = [];
  const openByDocxId = new Map<string, string[]>();

  for (const { marker, anchor } of boundaries) {
    if (marker.kind === "start") {
      const id = createEditorPermissionRangeId();
      const docxIdNum = Number.parseInt(marker.docxId, 10);
      const range: EditorPermissionRange = {
        id,
        ...(Number.isNaN(docxIdNum) ? {} : { docxIdHint: docxIdNum }),
        ...(marker.editorGroup !== undefined
          ? { editorGroup: marker.editorGroup }
          : {}),
        ...(marker.editor !== undefined ? { editor: marker.editor } : {}),
        ...(marker.colFirst !== undefined ? { colFirst: marker.colFirst } : {}),
        ...(marker.colLast !== undefined ? { colLast: marker.colLast } : {}),
        start: anchor,
      };
      items[id] = range;
      order.push(id);
      const stack = openByDocxId.get(marker.docxId);
      if (stack) {
        stack.push(id);
      } else {
        openByDocxId.set(marker.docxId, [id]);
      }
      continue;
    }

    const stack = openByDocxId.get(marker.docxId);
    const id = stack?.pop();
    if (!id) continue;
    const range = items[id];
    if (range) {
      range.end = anchor;
    }
  }

  return order.length > 0 ? { items, order } : undefined;
}
