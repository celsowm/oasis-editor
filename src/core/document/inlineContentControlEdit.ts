import { stylesEqual } from "@/core/textStyle/textStyleMutations.js";
import { createEditorNodeId } from "@/core/editorState.js";
import type {
  EditorParagraphNode,
  EditorState,
  EditorTextStyle,
} from "@/core/model.js";
import { getParagraphs, positionToParagraphOffset } from "@/core/model.js";
import { cloneStateWithParagraphs } from "./blockReplacement.js";

/** Whether a one-paragraph selection is inside a multiline plain-text control. */
export function isMultilinePlainControlSelection(state: EditorState): boolean {
  const { anchor, focus } = state.selection;
  if (anchor.paragraphId !== focus.paragraphId) return false;
  const paragraph = getParagraphs(state).find(
    (item) => item.id === focus.paragraphId,
  );
  const focusRun = paragraph?.runs.find((run) => run.id === focus.runId);
  const anchorRun = paragraph?.runs.find((run) => run.id === anchor.runId);
  if (!paragraph || !focusRun || !anchorRun) return false;
  const wrappers = [
    ...(paragraph.sdtWrappers ?? []),
    ...(focusRun.sdtWrappers ?? []),
  ];
  const wrapper = wrappers.at(-1);
  if (
    wrapper?.sdtPr.subtype?.kind !== "text" ||
    !wrapper.sdtPr.subtype.multiline
  )
    return false;
  return (
    paragraph.sdtWrappers?.some((item) => item.groupId === wrapper.groupId) ||
    !!anchorRun.sdtWrappers?.some((item) => item.groupId === wrapper.groupId)
  );
}

/** Edit within one inline control without slicing away its wrapper on a whole-value replacement. */
export function replaceInlineContentControlText(
  state: EditorState,
  text: string | undefined,
  options: { range?: [number, number]; styles?: EditorTextStyle } = {},
): EditorState | undefined {
  const { anchor, focus } = state.selection;
  if (anchor.paragraphId !== focus.paragraphId) return undefined;
  const paragraphs = getParagraphs(state);
  const paragraph = paragraphs.find(({ id }) => id === focus.paragraphId);
  if (!paragraph?.runs.some((run) => run.sdtWrappers?.length)) return undefined;
  const offsets = options.range ?? [
    positionToParagraphOffset(paragraph, anchor),
    positionToParagraphOffset(paragraph, focus),
  ];
  const start = Math.min(...offsets);
  const end = Math.max(...offsets);
  const runs = paragraph.runs;
  let offset = 0;
  const positions = runs.map((run) => {
    const start = offset;
    offset += run.text.length;
    return { start, end: offset };
  });
  const index =
    start === end
      ? runs.findIndex((run) => run.id === focus.runId)
      : positions.findIndex((position) => position.end > start);
  const current = runs[index];
  const wrapper = current?.sdtWrappers?.[0];
  if (!wrapper) return undefined;
  const { dataBinding, lock, subtype, temporary, showingPlcHdr } =
    wrapper.sdtPr;
  if (!dataBinding && !temporary && (!lock || lock === "unlocked"))
    return undefined;
  const sameControl = (run: typeof current): boolean =>
    run?.kind === "text" &&
    !run.revision &&
    !run.revisionRangeMarker &&
    run.sdtWrappers?.length === 1 &&
    run.sdtWrappers[0]?.groupId === wrapper.groupId;
  let last = index;
  while (positions[last]!.end < end && sameControl(runs[last + 1])) last += 1;
  if (positions[last]!.end < end) return undefined;
  if (lock && lock !== "unlocked" && lock !== "sdtLocked") return state;
  if (
    !sameControl(current) ||
    (dataBinding && subtype?.kind !== "text") ||
    showingPlcHdr ||
    state.trackChangesEnabled ||
    text === undefined ||
    (dataBinding &&
      (/[\r\t]/.test(text) ||
        (text.includes("\n") &&
          !(subtype?.kind === "text" && subtype.multiline))))
  )
    return state;

  const firstOffset = start - positions[index]!.start;
  const lastOffset = end - positions[last]!.start;
  const firstText = current.text.slice(0, firstOffset);
  const lastRun = runs[last]!;
  const lastText = lastRun.text.slice(lastOffset);
  const inserted = {
    ...current,
    text: firstText + text,
    styles: (text && options.styles) || current.styles,
  };
  // Keep untouched formatting on either side of a replacement.
  const fragments =
    text && firstText && !stylesEqual(inserted.styles, current.styles)
      ? [
          { ...current, text: firstText },
          {
            ...inserted,
            id: createEditorNodeId("run"),
            text,
          },
        ]
      : [inserted];
  const caretRun = fragments.at(-1)!;
  const caretOffset = caretRun.text.length;
  if (lastText && stylesEqual(caretRun.styles, lastRun.styles)) {
    caretRun.text += lastText;
  } else if (lastText) {
    fragments.push({
      ...lastRun,
      id: last === index ? createEditorNodeId("run") : lastRun.id,
      text: lastText,
    });
  }
  const keep = fragments.filter((run) => run.text || run === caretRun);
  const next: EditorParagraphNode = {
    ...paragraph,
    runs: [...runs.slice(0, index), ...keep, ...runs.slice(last + 1)],
  };
  const caret = {
    paragraphId: paragraph.id,
    runId: caretRun.id,
    offset: caretOffset,
  };
  return cloneStateWithParagraphs(
    state,
    paragraphs.map((item) => (item === paragraph ? next : item)),
    { anchor: caret, focus: caret },
  );
}
