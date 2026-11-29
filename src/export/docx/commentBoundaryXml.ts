import type { CommentBoundaryEvent } from "./docxTypes.js";

/** Serialize one comment range boundary into a paragraph's run stream. */
export function serializeCommentRangeEvent(
  event: CommentBoundaryEvent,
): string {
  switch (event.kind) {
    case "start":
      return `<w:commentRangeStart w:id="${event.wId}"/>`;
    case "end":
      return `<w:commentRangeEnd w:id="${event.wId}"/>`;
    case "reference":
      // No `w:rStyle` so we never dangle a reference to an undefined style;
      // Word supplies the CommentReference style itself.
      return `<w:r><w:commentReference w:id="${event.wId}"/></w:r>`;
  }
}
