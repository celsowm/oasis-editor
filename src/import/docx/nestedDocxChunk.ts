import type {
  EditorBlockNode,
  EditorFootnotes,
  EditorNamedStyle,
} from "@/core/model.js";
import {
  EDITOR_ASSET_REF_PREFIX,
  resolveDefaultParagraphStyleId,
  resolveImageSrc,
} from "@/core/model.js";

import { registerImageAsset, type AssetRegistry } from "./assetRegistry.js";

export async function readNestedDocxChunk(
  buffer: ArrayBuffer,
  assets: AssetRegistry,
  matchSource: boolean,
): Promise<EditorBlockNode[]> {
  if (!assets.importNestedDocument) return [];
  const nested = await assets.importNestedDocument(buffer);
  const prefix = "chunk-" + nested.id.replace(":", "-");
  const blocks = nested.sections?.flatMap((section) => section.blocks) ?? [];
  const defaultStyle = resolveDefaultParagraphStyleId(nested.styles);
  const footnoteIds = new Map<string, string>();
  const endnoteIds = new Map<string, string>();
  const commentIds = new Map<string, string>();
  for (const id of Object.keys(nested.footnotes?.items ?? {})) {
    footnoteIds.set(id, `${prefix}-${id}`);
  }
  for (const id of Object.keys(nested.endnotes?.items ?? {})) {
    endnoteIds.set(id, `${prefix}-${id}`);
  }
  for (const id of nested.comments?.order ??
    Object.keys(nested.comments?.items ?? {})) {
    commentIds.set(id, `${prefix}-${id}`);
  }
  const styleIds = new Map<string, string>();
  const parent = Object.values(assets.parentStyles ?? {});
  const matched = new Set<string>();
  for (const style of Object.values(nested.styles ?? {})) {
    const target = matchSource
      ? undefined
      : (parent.find(
          (candidate) =>
            candidate.type === style.type && candidate.id === style.id,
        ) ??
        parent.find(
          (candidate) =>
            candidate.type === style.type &&
            candidate.name.toLowerCase() === style.name.toLowerCase(),
        ));
    if (target) matched.add(style.id);
    styleIds.set(style.id, target?.id ?? prefix + "-" + style.id);
  }
  for (const style of Object.values(nested.styles ?? {})) {
    if (matched.has(style.id)) continue;
    const id = styleIds.get(style.id)!;
    const copy: EditorNamedStyle = {
      ...style,
      id,
      isDefault: false,
      builtinStyle: undefined,
      basedOn: styleIds.get(style.basedOn ?? ""),
      nextStyle: styleIds.get(style.nextStyle ?? ""),
    };
    if (copy.paragraphStyle)
      copy.paragraphStyle = { ...copy.paragraphStyle, styleId: id };
    if (copy.tableStyle) copy.tableStyle = { ...copy.tableStyle, styleId: id };
    assets.chunkStyles[id] = copy;
  }

  function remap(items: EditorBlockNode[]): void {
    for (const block of items) {
      if (block.type === "table") {
        if (block.style?.styleId)
          block.style.styleId = styleIds.get(block.style.styleId);
        for (const row of block.rows) {
          for (const cell of row.cells) remap(cell.blocks);
        }
        continue;
      }
      const styleId = styleIds.get(block.style?.styleId ?? defaultStyle ?? "");
      if (styleId || block.style?.styleId)
        block.style = { ...block.style, styleId };
      if (block.list?.instanceId)
        block.list.instanceId = prefix + "-" + block.list.instanceId;
      for (const run of block.runs) {
        if (run.styles?.styleId)
          run.styles.styleId = styleIds.get(run.styles.styleId);
        if (run.kind === "textBox") remap(run.textBox.blocks);
        if (run.kind === "footnoteReference") {
          const mapped = footnoteIds.get(run.footnoteReference.footnoteId);
          if (mapped) {
            run.footnoteReference = {
              ...run.footnoteReference,
              footnoteId: mapped,
            };
          }
        }
        if (run.kind === "endnoteReference") {
          const mapped = endnoteIds.get(run.endnoteReference.endnoteId);
          if (mapped) {
            run.endnoteReference = {
              ...run.endnoteReference,
              endnoteId: mapped,
            };
          }
        }
        if (
          run.kind === "image" &&
          run.image.src.startsWith(EDITOR_ASSET_REF_PREFIX)
        ) {
          const src = run.image.src;
          run.image.src = registerImageAsset(
            assets,
            prefix + "/" + src,
            resolveImageSrc(nested, src),
          );
        }
      }
    }
  }
  remap(blocks);

  const registerNoteStory = (
    target: EditorFootnotes,
    source: EditorFootnotes | undefined,
    ids: Map<string, string>,
  ): void => {
    if (!source) return;
    if (!target.settings && source.settings) {
      target.settings = structuredClone(source.settings);
    }
    for (const key of [
      "separator",
      "continuationSeparator",
      "continuationNotice",
    ] as const) {
      if (!target[key] && source[key]) {
        const copy = structuredClone(source[key]!);
        remap(copy);
        target[key] = copy;
      }
    }
    for (const [oldId, note] of Object.entries(source.items)) {
      const newId = ids.get(oldId);
      if (!newId) continue;
      const copy = structuredClone(note);
      copy.id = newId;
      remap(copy.blocks);
      target.items[newId] = copy;
    }
  };

  if (nested.footnotes) {
    assets.chunkFootnotes ??= { items: {} };
    registerNoteStory(assets.chunkFootnotes, nested.footnotes, footnoteIds);
  }
  if (nested.endnotes) {
    assets.chunkEndnotes ??= { items: {} };
    registerNoteStory(assets.chunkEndnotes, nested.endnotes, endnoteIds);
  }
  if (nested.comments) {
    const target = (assets.chunkComments ??= { items: {}, order: [] });
    for (const oldId of nested.comments.order) {
      const comment = nested.comments.items[oldId];
      const newId = commentIds.get(oldId);
      if (!comment || !newId) continue;
      const copy = structuredClone(comment);
      copy.id = newId;
      if (copy.parentId) {
        copy.parentId = commentIds.get(copy.parentId) ?? copy.parentId;
      }
      if (copy.blocks) remap(copy.blocks);
      target.items[newId] = copy;
      if (!target.order.includes(newId)) target.order.push(newId);
    }
  }
  return blocks;
}
