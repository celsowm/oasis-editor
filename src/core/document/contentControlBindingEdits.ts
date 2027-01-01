import type {
  EditorPosition,
  EditorSdtBlockWrapper,
  EditorSdtPr,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  paragraphOffsetToPosition,
  positionToParagraphOffset,
} from "@/core/model.js";
import { transformBookmarksAcrossParagraphEdit } from "./bookmarkAnchors.js";
import { transformCommentsAcrossParagraphEdit } from "./commentAnchors.js";
import { guardPermissionRangeEdit } from "./permissionRangeGuard.js";
import { transformPermissionRangesAcrossParagraphEdit } from "./permissionRanges.js";
import { traverseContentControlStories } from "./contentControlTraversal.js";
import type { Control, ControlSpan } from "./contentControlIndex.js";

export interface BindingEdit {
  span: ControlSpan;
  value: string;
  control: Control;
  properties?: EditorSdtPr;
}

export function applyBindingEdits(
  state: EditorState,
  edits: BindingEdit[],
): EditorState {
  const byParagraph = new Map<string, BindingEdit[]>();
  for (const edit of edits) {
    const list = byParagraph.get(edit.span.paragraph.id);
    if (list) list.push(edit);
    else byParagraph.set(edit.span.paragraph.id, [edit]);
  }
  let { bookmarks, comments, permissionRanges } = state.document;
  let { anchor, focus } = state.selection;
  const document = traverseContentControlStories(state.document, {
    block: (block) => {
      if (block.type !== "paragraph") return block;
      const replacements = byParagraph.get(block.id);
      if (!replacements) return block;
      let paragraph = block;
      for (const { span, value, control, properties } of replacements.sort(
        (a, b) => b.span.start - a.span.start,
      )) {
        const old = paragraph;
        const start = old.runs
          .slice(0, span.start)
          .reduce((sum, run) => sum + run.text.length, 0);
        const length = old.runs
          .slice(span.start, span.end)
          .reduce((sum, run) => sum + run.text.length, 0);
        const original = old.runs.slice(span.start, span.end);
        let offset = 0;
        const replaceWrappers = (
          wrappers: EditorSdtBlockWrapper[] | undefined,
        ): EditorSdtBlockWrapper[] | undefined =>
          properties && wrappers
            ? wrappers.map((wrapper) =>
                wrapper.groupId === control.wrapper.groupId
                  ? { ...wrapper, sdtPr: properties }
                  : wrapper,
              )
            : wrappers;
        const replacement = original.map((run, index): EditorTextRun => {
          const text = value.slice(
            offset,
            index === original.length - 1
              ? undefined
              : offset + run.text.length,
          );
          offset += text.length;
          return run.text === text && !properties
            ? run
            : { ...run, text, sdtWrappers: replaceWrappers(run.sdtWrappers) };
        });
        const runs = [
          ...old.runs.slice(0, span.start),
          ...replacement,
          ...old.runs.slice(span.end),
        ];
        paragraph = {
          ...old,
          runs,
          sdtWrappers: replaceWrappers(old.sdtWrappers),
        };
        const remap = (position: EditorPosition): EditorPosition => {
          if (position.paragraphId !== old.id) return position;
          const offset = positionToParagraphOffset(old, position);
          const nextOffset =
            offset <= start
              ? offset
              : offset >= start + length
                ? offset + value.length - length
                : start + Math.min(offset - start, value.length);
          return paragraphOffsetToPosition(paragraph, nextOffset);
        };
        anchor = remap(anchor);
        focus = remap(focus);
        if (bookmarks)
          bookmarks = transformBookmarksAcrossParagraphEdit(
            bookmarks,
            [old],
            [paragraph],
          );
        if (comments)
          comments = transformCommentsAcrossParagraphEdit(
            comments,
            [old],
            [paragraph],
          );
        if (permissionRanges)
          permissionRanges = transformPermissionRangesAcrossParagraphEdit(
            permissionRanges,
            [old],
            [paragraph],
          );
      }
      return paragraph;
    },
  });
  return guardPermissionRangeEdit(state, {
    ...state,
    document: {
      ...document,
      bookmarks,
      comments,
      ...(permissionRanges !== state.document.permissionRanges
        ? { permissionRanges }
        : {}),
    },
    selection: { ...state.selection, anchor, focus },
  });
}
