import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import type { EditorDocument } from "@/core/model.js";
import {
  EFFECTIVE_TEXT_STYLE_DEFAULTS,
  getDocumentParagraphs,
  getBlockParagraphs,
  getRunTextBox,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";

export function collectPdfFontFamilies(
  document: EditorDocument,
): Set<string | null | undefined> {
  const families = new Set<string | null | undefined>([
    EFFECTIVE_TEXT_STYLE_DEFAULTS.fontFamily,
  ]);
  const pending = [...getDocumentParagraphs(document)];
  const seen = new Set<(typeof pending)[number]>();
  while (pending.length > 0) {
    const paragraph = pending.pop()!;
    if (seen.has(paragraph)) continue;
    seen.add(paragraph);
    families.add(
      resolveEffectiveTextStyleForParagraph(
        undefined,
        paragraph.style?.styleId,
        document.styles,
      ).fontFamily,
    );
    for (const run of paragraph.runs) {
      const textBox = getRunTextBox(run);
      if (textBox) pending.push(...textBox.blocks.flatMap(getBlockParagraphs));
      if (
        run.kind === "nativeChart" ||
        run.kind === "nativeSmartArt" ||
        (run.kind === "opaque" &&
          (run.opaque.objectKind === "chart" ||
            run.opaque.objectKind === "diagram"))
      ) {
        families.add("Arial");
      }
      if (run.kind === "opaque" && run.opaque.objectKind === "diagram") {
        const cache = resolveSmartArtCachedScene(
          document.sourcePackage,
          run.opaque,
          document.design?.themeData,
        );
        for (const shape of cache?.shapes ?? [])
          for (const p of shape.text?.paragraphs ?? []) families.add(p.family);
      }
      families.add(run.styles?.fontFamily);
      if (run.kind === "ruby") {
        families.add(run.ruby.styles?.fontFamily);
        for (const span of [
          ...(run.ruby.baseRuns ?? []),
          ...(run.ruby.readingRuns ?? []),
        ])
          families.add(span.styles?.fontFamily);
      }
    }
  }
  return families;
}
