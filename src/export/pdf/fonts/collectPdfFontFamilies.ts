import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import type { EditorDocument } from "@/core/model.js";
import {
  EFFECTIVE_TEXT_STYLE_DEFAULTS,
  getDocumentParagraphs,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";

export function collectPdfFontFamilies(
  document: EditorDocument,
): Set<string | null | undefined> {
  const families = new Set<string | null | undefined>([
    EFFECTIVE_TEXT_STYLE_DEFAULTS.fontFamily,
  ]);
  for (const paragraph of getDocumentParagraphs(document)) {
    families.add(
      resolveEffectiveTextStyleForParagraph(
        undefined,
        paragraph.style?.styleId,
        document.styles,
      ).fontFamily,
    );
    for (const run of paragraph.runs) {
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
    }
  }
  return families;
}
