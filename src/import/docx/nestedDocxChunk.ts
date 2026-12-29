import type { EditorBlockNode, EditorNamedStyle } from "@/core/model.js";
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
  return blocks;
}
