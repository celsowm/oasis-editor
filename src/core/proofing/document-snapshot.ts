/**
 * Build the proofing snapshot of a whole document.
 *
 * Walks the same stories the editor renders: body blocks, headers and
 * footers (all variants), footnotes and endnotes, descending into tables.
 * Each paragraph is adapted through `projectEditorParagraph` with *effective*
 * styles (named-style chain + local overrides), so `noProof`, `hidden` and
 * language tags inherited from styles or docDefaults are honoured — matching
 * what the renderer and the DOCX exporter see.
 *
 * This module is pure: no I/O, no globals, no editor instance. The caller
 * decides when to rebuild the snapshot (typically reactively, on every
 * committed document change).
 */

import type {
  EditorDocument,
  EditorParagraphNode,
  EditorBlockNode,
  EditorEditingZone,
} from "@/core/model.js";
import { getDocumentSections } from "@/core/model/documentSections.js";
import { getBlockParagraphs } from "@/core/model/paragraphWalker.js";
import {
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model/styleResolution.js";
import {
  projectEditorParagraph,
  type ParagraphProjection,
  type ProofRunStyle,
} from "./projection.js";

export type ProofingStoryZone = EditorEditingZone | "endnote";

export interface ProofingSnapshotParagraph {
  /** Stable logical paragraph id (`EditorParagraphNode.id`). */
  key: string;
  zone: ProofingStoryZone;
  /** Index of the section the paragraph belongs to (0 for notes). */
  sectionIndex: number;
  /** True when the paragraph participates in a list (direct or inherited). */
  listItem: boolean;
  projection: ParagraphProjection;
}

export interface ProofingSnapshotOptions {
  /**
   * Language used for runs with no explicit or inherited language. Hosts
   * usually pass the document default (e.g. from settings or creation
   * locale); without it such paragraphs fail request validation instead of
   * guessing a language.
   */
  fallbackLanguage?: string | null;
}

function effectiveRunResolver(
  document: EditorDocument,
): (
  run: EditorParagraphNode["runs"][number],
  paragraph: EditorParagraphNode,
) => ProofRunStyle {
  const styles = document.styles;
  return (run, paragraph) => {
    const effective = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      styles,
    );
    const language = effective.language as
      | {
          value?: string | null;
          eastAsia?: string | null;
          bidi?: string | null;
        }
      | undefined;
    return {
      language: language?.value ?? language?.eastAsia ?? language?.bidi ?? null,
      // An explicit `false` in OOXML means "check me"; only an effective
      // `true` suppresses checking.
      noProof: effective.noProof === true,
      hidden:
        effective.hidden === true ||
        effective.webHidden === true ||
        effective.specVanish === true,
    };
  };
}

function isListParagraph(
  paragraph: EditorParagraphNode,
  document: EditorDocument,
): boolean {
  if (paragraph.list) return true;
  const effective = resolveEffectiveParagraphStyle(
    paragraph.style,
    document.styles,
  );
  return Boolean(effective.list);
}

function collectBlockStory(
  blocks: EditorBlockNode[] | undefined,
  zone: ProofingStoryZone,
  sectionIndex: number,
  document: EditorDocument,
  fallbackLanguage: string | null,
  resolver: ReturnType<typeof effectiveRunResolver>,
  out: ProofingSnapshotParagraph[],
): void {
  if (!blocks) return;
  for (const paragraph of blocks.flatMap(getBlockParagraphs)) {
    out.push({
      key: paragraph.id,
      zone,
      sectionIndex,
      listItem: isListParagraph(paragraph, document),
      projection: {
        ...projectEditorParagraph(paragraph, resolver),
        fallbackLanguage,
      },
    });
  }
}

/**
 * @returns one entry per logical paragraph, in document order (sections, then
 * headers → body → footers per section, then footnotes/endnotes last). The
 * caller owns the ordering semantics; zones are reported, not interpreted.
 */
export function buildProofingSnapshot(
  document: EditorDocument,
  options: ProofingSnapshotOptions = {},
): ProofingSnapshotParagraph[] {
  const fallbackLanguage = options.fallbackLanguage ?? null;
  const resolver = effectiveRunResolver(document);
  const out: ProofingSnapshotParagraph[] = [];

  for (const [sectionIndex, section] of getDocumentSections(
    document,
  ).entries()) {
    collectBlockStory(
      section.header,
      "header",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.firstPageHeader,
      "header",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.evenPageHeader,
      "header",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.blocks,
      "main",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.footer,
      "footer",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.firstPageFooter,
      "footer",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
    collectBlockStory(
      section.evenPageFooter,
      "footer",
      sectionIndex,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
  }

  for (const note of Object.values(document.footnotes?.items ?? {})) {
    collectBlockStory(
      note.blocks,
      "footnote",
      0,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
  }
  for (const note of Object.values(document.endnotes?.items ?? {})) {
    collectBlockStory(
      note.blocks,
      "endnote",
      0,
      document,
      fallbackLanguage,
      resolver,
      out,
    );
  }

  return out;
}
