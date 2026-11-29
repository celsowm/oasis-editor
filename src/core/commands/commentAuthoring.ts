/**
 * Comment authoring is a document-model operation: the body and range anchors
 * live in EditorDocument.comments and are exported through the existing DOCX
 * comment parts. No parallel comment store is maintained.
 */
import type {
  EditorBlockNode,
  EditorComment,
  EditorCommentAnchor,
  EditorState,
} from "@/core/model.js";
import { getParagraphs, getParagraphText } from "@/core/model.js";
import { cloneBlock } from "@/core/cloneState.js";
import { getCommentBlocksText } from "@/core/commentBodies.js";
import { normalizeSelection } from "@/core/selection.js";
import { resolveWordSelection } from "@/core/wordBoundaries.js";

/** Bounds keep a comment body from becoming a package-level resource hazard. */
const MAX_COMMENT_BLOCKS = 200;
const MAX_COMMENT_BODY_LENGTH = 20_000;

export interface CommentContent {
  id: string;
  author: string;
  text: string;
  date: number;
  authorId?: string;
}

export interface CommentRange {
  start: EditorCommentAnchor;
  end: EditorCommentAnchor;
}

/**
 * A selection becomes a range; a caret on existing text expands to the word
 * under the caret. Blank documents cannot create invisible, unselectable
 * zero-width annotations.
 */
export function getCommentRangeForSelection(
  state: EditorState,
): CommentRange | null {
  const paragraphs = getParagraphs(state);
  if (
    !paragraphs.length ||
    !paragraphs.some((p) => p.id === state.selection.anchor.paragraphId) ||
    !paragraphs.some((p) => p.id === state.selection.focus.paragraphId)
  ) {
    return null;
  }
  const range = normalizeSelection(state, paragraphs);
  const start = paragraphs[range.startIndex]!;
  const end = paragraphs[range.endIndex]!;
  let startOffset = range.startParagraphOffset;
  let endOffset = range.endParagraphOffset;
  if (range.isCollapsed) {
    const text = getParagraphText(start);
    const word = resolveWordSelection(text, startOffset);
    if (word.end <= word.start) return null;
    startOffset = word.start;
    endOffset = word.end;
  }
  if (start.id === end.id && startOffset >= endOffset) return null;
  return {
    start: { paragraphId: start.id, offset: startOffset },
    end: { paragraphId: end.id, offset: endOffset },
  };
}

function validContent(content: CommentContent): boolean {
  return Boolean(
    content.id.trim() &&
    content.author.trim() &&
    content.text.trim() &&
    Number.isFinite(content.date),
  );
}

function appendComment(
  state: EditorState,
  comment: EditorComment,
): EditorState {
  const existing = state.document.comments;
  if (existing?.items[comment.id]) return state;
  return {
    ...state,
    document: {
      ...state.document,
      comments: {
        items: { ...(existing?.items ?? {}), [comment.id]: comment },
        order: [...(existing?.order ?? []), comment.id],
      },
    },
  };
}

/** Creates a single anchored thread; metadata and selection remain immutable. */
export function insertCommentAtSelection(
  state: EditorState,
  content: CommentContent,
): EditorState {
  const range = getCommentRangeForSelection(state);
  if (!range || !validContent(content)) return state;
  return appendComment(state, {
    ...content,
    author: content.author.trim(),
    text: content.text.trim(),
    ...range,
  });
}

/** Replies deliberately have no duplicate range anchors; OOXML binds them by parent. */
export function replyToComment(
  state: EditorState,
  parentId: string,
  content: CommentContent,
): EditorState {
  if (!state.document.comments?.items[parentId] || !validContent(content)) {
    return state;
  }
  return appendComment(state, {
    ...content,
    author: content.author.trim(),
    text: content.text.trim(),
    parentId,
  });
}

/**
 * Replace a comment body with a structured block story while keeping the flat
 * `text` projection in sync. Imported rich bodies and newly authored ones use
 * the same representation, so Word sees formatting/tables/links rather than a
 * mangled plain-text fallback. Refuses structurally invalid or oversized input
 * instead of partially mutating the comment.
 */
export function replaceCommentBody(
  state: EditorState,
  commentId: string,
  blocks: readonly EditorBlockNode[],
): EditorState {
  const registry = state.document.comments;
  const original = registry?.items[commentId];
  if (!registry || !original || blocks.length === 0) {
    return state;
  }
  if (blocks.length > MAX_COMMENT_BLOCKS) {
    return state;
  }
  for (const block of blocks) {
    if (
      !block ||
      typeof block.id !== "string" ||
      !block.id ||
      (block.type !== "paragraph" && block.type !== "table")
    ) {
      return state;
    }
  }
  const cloned = blocks.map(cloneBlock);
  const text = getCommentBlocksText(cloned);
  if (!text.trim() || text.length > MAX_COMMENT_BODY_LENGTH) {
    return state;
  }
  return {
    ...state,
    document: {
      ...state.document,
      comments: {
        ...registry,
        items: {
          ...registry.items,
          [commentId]: { ...original, blocks: cloned, text },
        },
      },
    },
  };
}

/** Render a nested discussion in document insertion order without duplicating anchors. */
export function collectCommentThreadReplies(
  comments: Readonly<Record<string, EditorComment>>,
  parentId: string,
): EditorComment[] {
  if (!comments[parentId]) return [];
  const children = new Map<string, EditorComment[]>();
  for (const comment of Object.values(comments)) {
    if (!comment.parentId) continue;
    const siblings = children.get(comment.parentId) ?? [];
    siblings.push(comment);
    children.set(comment.parentId, siblings);
  }
  const visited = new Set<string>([parentId]);
  const replies: EditorComment[] = [];
  const stack = [...(children.get(parentId) ?? [])].reverse();
  while (stack.length > 0) {
    const reply = stack.pop()!;
    if (visited.has(reply.id)) continue;
    visited.add(reply.id);
    replies.push(reply);
    const nested = children.get(reply.id) ?? [];
    for (let index = nested.length - 1; index >= 0; index -= 1) {
      stack.push(nested[index]!);
    }
  }
  return replies;
}

/**
 * Modify only the comment body. Keep its stable id, author, creation date,
 * anchors, resolved flag and parent id for reliable DOCX round-tripping.
 * A blank body or identical normalized value produces no transaction.
 */
export function editCommentText(
  state: EditorState,
  commentId: string,
  text: string,
): EditorState {
  const registry = state.document.comments;
  const original = registry?.items[commentId];
  const updatedText = text.trim();
  if (!registry || !original || !updatedText || original.text === updatedText) {
    return state;
  }
  return {
    ...state,
    document: {
      ...state.document,
      comments: {
        ...registry,
        items: {
          ...registry.items,
          [commentId]: { ...original, text: updatedText },
        },
      },
    },
  };
}
