import type { EditorParagraphNode, EditorTextRun } from "@/core/model.js";

/**
 * What a run contributes to the proofing projection.
 *
 * `text` is prose that may be checked. `object`, `deleted`, `field` and hidden
 * runs stay in the coordinate space as length-preserving object-replacement
 * characters but are never sent to the engine as checkable prose.
 */
export type ProofRunKind = "text" | "object" | "deleted" | "field";

export interface ProofRunInput {
  text: string;
  /** Explicit or inherited language tag; `null` means use the projection fallback. */
  language?: string | null;
  /** Effective `w:noProof`: keep the text but skip checking it. */
  noProof?: boolean;
  /** Effective hidden/web-hidden/spec-vanish text. */
  hidden?: boolean;
  kind?: ProofRunKind;
}

export interface ParagraphProjection {
  /** Stable logical paragraph id, never a page/screen index. */
  paragraphKey: string;
  runs: readonly ProofRunInput[];
  /**
   * Optional source text. When present the builder asserts that the runs still
   * concatenate to exactly this text, catching stale snapshots.
   */
  text?: string;
  /** Host/document fallback for runs without an explicit language. */
  fallbackLanguage?: string | null;
}

export interface ProofRunStyle {
  language?: string | null;
  noProof?: boolean;
  hidden?: boolean;
  /** Explicit skip for protected or otherwise unqualified content. */
  skip?: boolean;
}

export type ProofRunStyleResolver = (
  run: EditorTextRun,
  paragraph: EditorParagraphNode,
) => ProofRunStyle;

function directRunKind(run: EditorTextRun): ProofRunKind {
  if (run.revision?.type === "delete") return "deleted";
  if (run.kind === "fieldInstruction") return "field";
  if (run.kind === "text" || run.kind === "sym") return "text";
  return "object";
}

/**
 * Resolve only the run's direct formatting. Effective style inheritance,
 * docDefaults, table styles and script-based language selection belong to the
 * snapshot controller (PF-04), which should pass its own resolver.
 */
export function directRunProofStyle(run: EditorTextRun): ProofRunStyle {
  const language = run.styles?.language;
  return {
    language: language?.value ?? language?.eastAsia ?? language?.bidi ?? null,
    noProof: run.styles?.noProof === true,
    hidden:
      run.styles?.hidden === true ||
      run.styles?.webHidden === true ||
      run.styles?.specVanish === true,
  };
}

/**
 * Adapt one editor paragraph to the pure proofing projection. The caller owns
 * language inheritance and the document fallback; this function only preserves
 * run order, offsets and the skip/mask semantics.
 */
export function projectEditorParagraph(
  paragraph: EditorParagraphNode,
  resolveRunStyle: ProofRunStyleResolver = directRunProofStyle,
): ParagraphProjection {
  const runs: ProofRunInput[] = paragraph.runs.map((run) => {
    const style = resolveRunStyle(run, paragraph);
    return {
      text: run.text,
      language: style.language ?? null,
      noProof: style.noProof === true || style.skip === true,
      hidden: style.hidden === true,
      kind: directRunKind(run),
    };
  });
  return { paragraphKey: paragraph.id, runs };
}
