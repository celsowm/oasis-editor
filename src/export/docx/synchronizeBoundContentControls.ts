import type {
  EditorBlockNode,
  EditorDocument,
  EditorParagraphNode,
  EditorSdtBlockWrapper,
  EditorTableCellNode,
  EditorTableRowNode,
} from "@/core/model.js";
import { getParagraphText } from "@/core/model.js";
import { traverseContentControlStories } from "@/core/document/contentControlTraversal.js";
import { contentControlStoredValue } from "@/core/document/contentControlValues.js";
import {
  resolveCustomXmlBinding,
  writeCustomXmlBinding,
} from "@/ooxml/word/customXmlBinding.js";

interface BoundControlAccumulator {
  wrapper: EditorSdtBlockWrapper;
  value: string;
}

function appendBoundControlText(
  controls: Map<string, BoundControlAccumulator>,
  wrapper: EditorSdtBlockWrapper,
  text: string,
  separator: string,
): void {
  if (!wrapper.sdtPr.dataBinding) return;
  const current = controls.get(wrapper.groupId);
  if (current) {
    current.value += `${separator}${text}`;
  } else {
    controls.set(wrapper.groupId, { wrapper, value: text });
  }
}

function collectCellText(cell: EditorTableCellNode): string {
  return cell.blocks.map(collectBlockText).filter(Boolean).join("\n");
}

function collectRowText(row: EditorTableRowNode): string {
  return row.cells.map(collectCellText).filter(Boolean).join("\t");
}

function collectBlockText(block: EditorBlockNode): string {
  if (block.type === "paragraph") return getParagraphText(block);
  return block.rows.map(collectRowText).filter(Boolean).join("\n");
}

function collectInlineBoundControls(
  paragraph: EditorParagraphNode,
  controls: Map<string, BoundControlAccumulator>,
): void {
  for (const run of paragraph.runs) {
    for (const wrapper of run.sdtWrappers ?? []) {
      appendBoundControlText(controls, wrapper, run.text, "");
    }
  }
}

export function collectBoundControlValues(
  document: EditorDocument,
): Map<string, BoundControlAccumulator> {
  const controls = new Map<string, BoundControlAccumulator>();
  traverseContentControlStories(document, {
    block: (block) => {
      for (const wrapper of block.sdtWrappers ?? []) {
        appendBoundControlText(
          controls,
          wrapper,
          collectBlockText(block),
          "\n",
        );
      }
      if (block.type === "paragraph")
        collectInlineBoundControls(block, controls);
      return block;
    },
    row: (row) => {
      for (const wrapper of row.sdtWrappers ?? []) {
        appendBoundControlText(controls, wrapper, collectRowText(row), "\n");
      }
    },
    cell: (cell) => {
      for (const wrapper of cell.sdtWrappers ?? []) {
        appendBoundControlText(controls, wrapper, collectCellText(cell), "\n");
      }
    },
  });
  return controls;
}

export function synchronizeBoundContentControls(
  document: EditorDocument,
): number {
  if (!document.sourcePackage) return 0;
  const controls = collectBoundControlValues(document);
  const baseline = document.sourcePackage.contentControlBindingBaseline;
  const semanticBaseline =
    document.sourcePackage.contentControlBindingSemanticBaseline;

  // Resolve all aliases before writing. Divergent cached values must not
  // overwrite the backing store according to document traversal order.
  const targets = new Map<
    string,
    {
      binding: NonNullable<EditorSdtBlockWrapper["sdtPr"]["dataBinding"]>;
      current: string;
      values: Set<string>;
      changed: boolean;
      placeholder: boolean;
      unsupported: boolean;
    }
  >();
  for (const [id, { wrapper, value }] of controls) {
    const binding = wrapper.sdtPr.dataBinding;
    if (!binding) continue;
    const target = resolveCustomXmlBinding(document.sourcePackage, binding);
    if (!target) continue;
    const entry = targets.get(target.targetKey) ?? {
      binding,
      current: target.value,
      values: new Set<string>(),
      changed: false,
      placeholder: false,
      unsupported: false,
    };
    const storedValue = contentControlStoredValue(wrapper.sdtPr, value);
    if (storedValue !== null) entry.values.add(storedValue);
    entry.changed ||=
      baseline?.[id] !== value ||
      (semanticBaseline !== undefined && semanticBaseline[id] !== storedValue);
    entry.placeholder ||= wrapper.sdtPr.showingPlcHdr === true;
    entry.unsupported ||= storedValue === null;
    targets.set(target.targetKey, entry);
  }
  let synchronized = 0;
  for (const {
    binding,
    current,
    values,
    changed,
    placeholder,
    unsupported,
  } of targets.values()) {
    const value = values.values().next().value;
    if (
      changed &&
      !placeholder &&
      !unsupported &&
      values.size === 1 &&
      value !== undefined &&
      current !== value &&
      writeCustomXmlBinding(document.sourcePackage, binding, value)
    )
      synchronized += 1;
  }
  return synchronized;
}
