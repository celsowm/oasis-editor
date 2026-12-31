import type { EditorImageRunData, EditorState } from "@/core/model.js";
import { collectControls, type Control } from "./contentControlIndex.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import { applyContentControlTransaction } from "./contentControlTransactions.js";

export interface ReplacePictureControlInput {
  /** Target control id; when omitted the picture control at the caret is used. */
  groupId?: string;
  src: string;
  width?: number;
  height?: number;
  alt?: string;
  title?: string;
}

function runStartOffsets(runs: Control["pieces"][number]["value"]): number[] {
  const list = Array.isArray(runs) ? runs : [];
  const offsets: number[] = [];
  let offset = 0;
  for (const run of list) {
    offsets.push(offset);
    offset += run.text.length;
  }
  return offsets;
}

function pictureControlAtSelection(state: EditorState): Control | undefined {
  const controls = collectControls(state.document);
  const focus = state.selection.focus;
  for (const control of controls.values()) {
    if (control.wrapper.sdtPr.subtype?.kind !== "picture") continue;
    if (control.pieces.length !== 1) continue;
    const piece = control.pieces[0]!;
    const span = piece.span;
    if (!span || span.paragraph.id !== focus.paragraphId) continue;
    if (!Array.isArray(piece.value)) continue;
    const starts = runStartOffsets(piece.value);
    const start = starts[span.start] ?? 0;
    const end =
      (starts[span.end] ?? start) +
      (piece.value[span.end - 1]?.text.length ?? 0);
    const offset = focus.offset;
    if (offset !== undefined && offset >= start && offset <= end)
      return control;
  }
  return undefined;
}

function normalizePictureImage(
  input: ReplacePictureControlInput,
): EditorImageRunData | undefined {
  if (
    typeof input.src !== "string" ||
    input.src.length === 0 ||
    input.src.length > 4_000_000
  )
    return undefined;
  const width =
    typeof input.width === "number" && Number.isFinite(input.width)
      ? Math.max(1, Math.round(input.width))
      : 96;
  const height =
    typeof input.height === "number" && Number.isFinite(input.height)
      ? Math.max(1, Math.round(input.height))
      : 96;
  return {
    src: input.src,
    width,
    height,
    ...(input.alt !== undefined ? { alt: input.alt } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
  };
}

/** Replace the image content of a picture content control as one guarded edit. */
export function replacePictureContentControl(
  state: EditorState,
  input: ReplacePictureControlInput,
  report: Parameters<typeof applyContentControlTransaction>[2] = () => {},
): EditorState {
  const control = input.groupId
    ? collectControls(state.document).get(input.groupId)
    : pictureControlAtSelection(state);
  if (!control || control.wrapper.sdtPr.subtype?.kind !== "picture")
    return state;
  if (control.pieces.length !== 1) return state;
  const piece = control.pieces[0]!;
  const span = piece.span;
  if (!span || !Array.isArray(piece.value)) return state;
  const image = normalizePictureImage(input);
  if (!image) return state;
  const runs = span.paragraph.runs;
  const first = runs[span.start];
  if (!first) return state;
  const wrapper = control.wrapper;
  const preservedWrappers = (first.sdtWrappers ?? []).map((candidate) =>
    candidate.groupId === wrapper.groupId
      ? {
          ...candidate,
          sdtPr: {
            ...candidate.sdtPr,
            ...(candidate.sdtPr.showingPlcHdr ? { showingPlcHdr: false } : {}),
          },
        }
      : candidate,
  );
  const replacementRun: typeof first = {
    id: first.id,
    kind: "image",
    text: "\uFFFC",
    image,
    ...(first.revision ? { revision: first.revision } : {}),
    ...(preservedWrappers.length > 0
      ? { sdtWrappers: preservedWrappers }
      : { sdtWrappers: [wrapper] }),
  };
  const document = traverseContentControlStories(state.document, {
    block: (block) => {
      if (block.type !== "paragraph" || block.id !== span.paragraph.id)
        return block;
      const nextRuns = [
        ...block.runs.slice(0, span.start),
        replacementRun,
        ...block.runs.slice(span.end),
      ];
      return { ...block, runs: nextRuns };
    },
  });
  if (document === state.document) return state;
  const proposed: EditorState = { ...state, document };
  return applyContentControlTransaction(state, proposed, report);
}

/** Return the first picture control id at the caret, when there is one. */
export function pictureContentControlAtSelection(
  state: EditorState,
): string | undefined {
  return pictureControlAtSelection(state)?.wrapper.groupId;
}
