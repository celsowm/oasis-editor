import type {
  EditorRubyAlign,
  EditorState,
  EditorTextRun,
  EditorParagraphNode,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  paragraphOffsetToPosition,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldInlineSelectionProtected } from "@/core/document/fieldMutation.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { sliceRuns } from "@/core/document/paragraphRuns.js";
import { normalizeSelection } from "@/core/selection.js";
import { stylesEqual } from "@/core/textStyle/textStyleMutations.js";
import { createEditorNodeId } from "@/core/editorState.js";
import { updateRubyReadingRuns } from "@/core/document/rubySpans.js";

export interface PhoneticGuidePayload {
  ruby: string | null;
  align?: EditorRubyAlign;
  size?: number;
  offset?: number;
}

export interface PhoneticGuideTarget {
  key: string;
  base: string;
  ruby?: string;
  align: EditorRubyAlign;
  size: number;
  offset: number;
}

const ALIGNMENTS: readonly EditorRubyAlign[] = [
  "center",
  "distributeLetter",
  "distributeSpace",
  "left",
  "right",
  "rightVertical",
];

interface ResolvedTarget {
  paragraph: EditorParagraphNode;
  paragraphIndex: number;
  run: EditorTextRun;
  start: number;
  end: number;
  text: string;
}

function resolveTarget(state: EditorState): ResolvedTarget | undefined {
  const selected = normalizeSelection(state);
  if (selected.startIndex !== selected.endIndex) return;
  const paragraph = getParagraphs(state)[selected.startIndex];
  if (!paragraph) return;
  const ranges: Array<{ run: EditorTextRun; start: number; end: number }> = [];
  let position = 0;
  for (const run of paragraph.runs) {
    const start = position;
    position += run.text.length;
    ranges.push({ run, start, end: position });
  }
  const allowed = (run: EditorTextRun): boolean =>
    !run.revision &&
    !run.revisionRangeMarker &&
    !run.sdtWrappers?.length &&
    !run.customXmlWrappers?.length;
  if (selected.isCollapsed) {
    const offset = selected.startParagraphOffset;
    const existing =
      ranges.find((r) => r.run.kind === "ruby" && r.start === offset) ??
      ranges.find(
        (r) => r.run.kind === "ruby" && r.start < offset && r.end >= offset,
      );
    if (
      !existing ||
      existing.run.kind !== "ruby" ||
      existing.run.ruby.restricted ||
      !allowed(existing.run)
    )
      return;
    return {
      paragraph,
      paragraphIndex: selected.startIndex,
      run: existing.run,
      start: existing.start,
      end: existing.end,
      text: existing.run.text,
    };
  }
  const start = selected.startParagraphOffset;
  const end = selected.endParagraphOffset;
  const touched = ranges.filter(
    (r) =>
      (r.start < end && r.end > start) ||
      (r.start === r.end && r.start > start && r.start < end),
  );
  if (touched.length === 1 && touched[0]!.run.kind === "ruby") {
    const existing = touched[0]!;
    if (
      existing.start !== start ||
      existing.end !== end ||
      existing.run.kind !== "ruby" ||
      existing.run.ruby.restricted ||
      !allowed(existing.run)
    )
      return;
    return {
      paragraph,
      paragraphIndex: selected.startIndex,
      run: existing.run,
      start,
      end,
      text: existing.run.text,
    };
  }
  const first = touched[0]?.run;
  if (
    !first ||
    first.kind !== "text" ||
    touched.some(
      ({ run }) =>
        run.kind !== "text" ||
        !allowed(run) ||
        !stylesEqual(first.styles, run.styles),
    )
  )
    return;
  const text = touched
    .map((r) =>
      r.run.text.slice(
        Math.max(0, start - r.start),
        Math.min(r.run.text.length, end - r.start),
      ),
    )
    .join("");
  return {
    paragraph,
    paragraphIndex: selected.startIndex,
    run: first,
    start,
    end,
    text,
  };
}

export function getPhoneticGuideTarget(
  state: EditorState,
): PhoneticGuideTarget | undefined {
  const target = resolveTarget(state);
  if (!target) return;
  const { paragraph, run, start, end, text } = target;
  const ruby = run.kind === "ruby" ? run.ruby : undefined;
  const effective = resolveEffectiveTextStyleForParagraph(
    run.styles,
    paragraph.style?.styleId,
    state.document.styles,
  );
  const baseSize = ruby?.baseSize ?? (effective.fontSize ?? 16) * 0.75;
  const size = ruby?.size ?? Math.max(1, Math.floor(baseSize) / 2);
  return {
    key: `${paragraph.id}:${run.id}:${start}:${end}`,
    base: text,
    ...(ruby ? { ruby: ruby.ruby } : {}),
    align: ruby?.align ?? "center",
    size,
    offset: ruby ? ruby.raise - 0.8 * baseSize - 0.2 * size : 0,
  };
}

/** Apply or remove one guide as a single state transition. Sizes are in points. */
export function setPhoneticGuide(
  state: EditorState,
  payload: PhoneticGuidePayload,
): EditorState {
  if (
    isDocumentTextLocked(state) ||
    state.trackChangesEnabled ||
    fieldInlineSelectionProtected(state)
  )
    return state;
  if (
    (payload.ruby !== null &&
      (typeof payload.ruby !== "string" || !payload.ruby)) ||
    (payload.align !== undefined && !ALIGNMENTS.includes(payload.align)) ||
    (payload.size !== undefined &&
      (!Number.isFinite(payload.size) ||
        payload.size < 1 ||
        payload.size > 1584)) ||
    (payload.offset !== undefined && !Number.isFinite(payload.offset))
  )
    return state;
  const target = resolveTarget(state);
  if (!target) return state;
  const { paragraph, run: base, start, end, text } = target;
  const paragraphs = getParagraphs(state);
  const existing = base.kind === "ruby" ? base : undefined;
  if (!existing && payload.ruby === null) return state;
  if (
    payload.ruby !== null &&
    Array.from(payload.ruby).length > 255 &&
    payload.ruby !== existing?.ruby.ruby
  )
    return state;
  if (
    !text ||
    (!existing && Array.from(text).length > 255) ||
    /[\r\n\t]/.test(text)
  )
    return state;
  const effective = resolveEffectiveTextStyleForParagraph(
    base.styles,
    paragraph.style?.styleId,
    state.document.styles,
  );
  const baseSize = existing?.ruby.baseSize ?? (effective.fontSize ?? 16) * 0.75;
  const size =
    payload.size ??
    existing?.ruby.size ??
    Math.max(1, Math.floor(baseSize) / 2);
  const previousOffset = existing
    ? existing.ruby.raise - 0.8 * baseSize - 0.2 * existing.ruby.size
    : 0;
  const raise =
    payload.offset === undefined && payload.size === undefined && existing
      ? existing.ruby.raise
      : (payload.offset ?? previousOffset) + 0.8 * baseSize + 0.2 * size;
  if (raise < 0 || !Number.isFinite(raise)) return state;
  if (
    existing &&
    payload.ruby === existing.ruby.ruby &&
    (payload.align ?? existing.ruby.align) === existing.ruby.align &&
    size === existing.ruby.size &&
    Math.abs(raise - existing.ruby.raise) < 0.000001
  )
    return state;
  const replacement: EditorTextRun =
    payload.ruby === null
      ? { id: base.id, kind: "text", text, styles: base.styles }
      : {
          id: base.id,
          kind: "ruby",
          text,
          styles: base.styles,
          ruby: {
            ruby: payload.ruby,
            align: payload.align ?? existing?.ruby.align ?? "center",
            size,
            raise,
            baseSize,
            ...(existing?.ruby.lang ? { lang: existing.ruby.lang } : {}),
            ...(existing?.ruby.styles
              ? { styles: { ...existing.ruby.styles } }
              : {}),
            ...(existing?.ruby.baseRuns
              ? { baseRuns: existing.ruby.baseRuns.map((run) => ({ ...run })) }
              : {}),
            ...(existing?.ruby.readingRuns
              ? {
                  readingRuns: updateRubyReadingRuns(
                    existing.ruby.readingRuns,
                    payload.ruby,
                  ),
                }
              : {}),
          },
        };
  const replacements: EditorTextRun[] =
    payload.ruby === null && existing?.ruby.baseRuns
      ? existing.ruby.baseRuns.map((span, index) => ({
          id: index === 0 ? base.id : createEditorNodeId("run"),
          kind: "text",
          text: span.text,
          styles: span.styles,
        }))
      : [replacement];
  const nextParagraph = {
    ...paragraph,
    runs: [
      ...sliceRuns(paragraph, 0, start),
      ...replacements,
      ...sliceRuns(paragraph, end, getParagraphLength(paragraph)),
    ],
  };
  const nextParagraphs = paragraphs.map((item, index) =>
    index === target.paragraphIndex ? nextParagraph : item,
  );
  const selection = {
    anchor: paragraphOffsetToPosition(nextParagraph, start),
    focus: paragraphOffsetToPosition(nextParagraph, end),
  };
  return applyCoreContentControlEdit(
    state,
    cloneStateWithParagraphs(state, nextParagraphs, selection),
  );
}
