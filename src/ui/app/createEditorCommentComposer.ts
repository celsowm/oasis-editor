import { createSignal } from "solid-js";
import type {
  EditorBlockNode,
  EditorState,
  EditorReviewActivityKind,
} from "@/core/model.js";
import { createEditorNodeId } from "@/core/editorState.js";
import { appendReviewChange } from "@/core/commands/reviewActivity.js";
import {
  getSelectedReviewComment,
  deleteReviewCommentById,
  setReviewCommentResolvedById,
} from "@/core/commands/reviewNavigation.js";
import {
  canEditReviewComment,
  canDeleteReviewThread,
  type OasisReviewAccess,
} from "@/core/commands/commentPermissions.js";
import {
  getCommentRangeForSelection,
  insertCommentAtSelection,
  replyToComment,
  editCommentText,
  replaceCommentBody,
} from "@/core/commands/commentAuthoring.js";
import {
  getCommentBlocksText,
  serializeCommentBlocksToHtml,
} from "@/core/commentBodies.js";
import { escapeHtml } from "@/core/html/htmlEscape.js";
import { importHtmlToEditorDocument } from "@/import/html/importHtmlToEditorDocument.js";

export interface CommentComposerDraft {
  mode: "new" | "reply" | "edit";
  /** Snapshot captured before modal focus steals the editor selection. */
  snapshot: EditorState;
  parentId?: string;
  parentAuthor?: string;
  parentText?: string;
  commentId?: string;
  commentAuthor?: string;
  commentText?: string;
  /** Rich body state, only when the imported body is flat paragraph content. */
  rich?: boolean;
  richBodyHtml?: string;
  commentBlocks?: readonly EditorBlockNode[];
}

export interface CommentComposerDeps {
  state: () => EditorState;
  isReadOnly: () => boolean;
  applyTransactionalState: (
    change: (current: EditorState) => EditorState,
  ) => void;
  focusInput: () => void;
  access?: () => OasisReviewAccess | undefined;
}

/** Parse the contenteditable HTML into the same block model used by DOCX bodies. */
function blocksFromRichHtml(html: string): EditorBlockNode[] | undefined {
  const imported = importHtmlToEditorDocument(html);
  const blocks = imported.sections?.[0]?.blocks;
  if (
    !blocks ||
    blocks.length === 0 ||
    blocks.some((block) => block.type !== "paragraph")
  ) {
    return undefined;
  }
  return getCommentBlocksText(blocks).trim() ? blocks : undefined;
}

/**
 * One instance per editor; never a global author, dialog, or comment state.
 * The return type is intentionally the self-derived `EditorCommentComposer`
 * alias, so annotating it here would circularly reference itself (TS2577);
 * consumers use the exported alias instead.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createEditorCommentComposer(deps: CommentComposerDeps) {
  const [draft, setDraft] = createSignal<CommentComposerDraft | null>(null);
  const [lastAuthor, setLastAuthor] = createSignal("");
  const [panelOpen, setPanelOpen] = createSignal(false);
  const togglePanel = (): boolean => {
    setPanelOpen(!panelOpen());
    return true;
  };
  const closePanel = (): void => {
    setPanelOpen(false);
  };

  const access = (): OasisReviewAccess | undefined => deps.access?.();
  const actor = (): { id: string; displayName: string } | null => {
    const identity = access()?.identity;
    return identity?.id.trim() && identity.displayName.trim()
      ? { id: identity.id.trim(), displayName: identity.displayName.trim() }
      : null;
  };
  const mayWrite = (): boolean =>
    !deps.isReadOnly() && (!access() || actor() !== null);
  const canCreate = (): boolean =>
    mayWrite() && getCommentRangeForSelection(deps.state()) !== null;
  const canReplyId = (id: string): boolean =>
    mayWrite() && Boolean(deps.state().document.comments?.items[id]);
  const canReply = (): boolean =>
    mayWrite() && getSelectedReviewComment(deps.state()) !== null;
  const canEditId = (id: string): boolean =>
    !deps.isReadOnly() &&
    canEditReviewComment(access(), deps.state().document.comments?.items[id]);
  const canEdit = (): boolean => {
    const selected = getSelectedReviewComment(deps.state());
    return selected !== null && canEditId(selected.id);
  };
  const canDeleteId = (id: string): boolean =>
    !deps.isReadOnly() &&
    canDeleteReviewThread(access(), deps.state().document.comments, id);
  const canDeleteSelected = (): boolean => {
    const selected = getSelectedReviewComment(deps.state());
    return selected !== null && canDeleteId(selected.id);
  };
  const canResolveId = canEditId;
  const canResolveSelected = (): boolean => {
    const selected = getSelectedReviewComment(deps.state());
    return selected !== null && canResolveId(selected.id);
  };
  const authorName = (): string => actor()?.displayName ?? lastAuthor();
  const authorLocked = (): boolean => access() !== undefined;
  const recordedActor = (
    fallback = "Local editor",
  ): {
    actorName: string;
    actorId?: string;
  } => {
    const identity = actor();
    return identity
      ? { actorName: identity.displayName, actorId: identity.id }
      : { actorName: fallback };
  };
  const recordChange = (
    before: EditorState,
    after: EditorState,
    kind: EditorReviewActivityKind,
    commentId: string,
    fallbackActor?: string,
    parentId?: string,
  ): EditorState =>
    appendReviewChange(before, after, {
      id: createEditorNodeId("review-activity"),
      kind,
      commentId,
      ...recordedActor(fallbackActor),
      timestamp: Date.now(),
      ...(parentId ? { parentId } : {}),
    });

  const openNew = (): boolean => {
    if (!canCreate()) return false;
    setDraft({ mode: "new", snapshot: deps.state() });
    return true;
  };

  /** Reply to the hovered thread without requiring selection changes. */
  const openReplyToId = (parentId: string): boolean => {
    if (!canReplyId(parentId)) return false;
    const snapshot = deps.state();
    const parent = snapshot.document.comments?.items[parentId];
    if (!parent) return false;
    setDraft({
      mode: "reply",
      snapshot,
      parentId: parent.id,
      parentAuthor: parent.author,
      parentText: parent.text,
    });
    return true;
  };

  const openReply = (): boolean => {
    if (!canReply()) return false;
    const parent = getSelectedReviewComment(deps.state());
    return parent ? openReplyToId(parent.id) : false;
  };

  /** An explicit comment id also allows editing an unanchored nested reply. */
  const openEditToId = (commentId: string): boolean => {
    if (!canEditId(commentId)) return false;
    const snapshot = deps.state();
    const comment = snapshot.document.comments?.items[commentId];
    if (!comment) return false;
    const richBodyHtml = serializeCommentBlocksToHtml(comment.blocks);
    setDraft({
      mode: "edit",
      snapshot,
      commentId,
      commentAuthor: comment.author,
      commentText: comment.text,
      ...(richBodyHtml !== undefined
        ? { rich: true, richBodyHtml, commentBlocks: comment.blocks }
        : {}),
    });
    return true;
  };

  /** Switch the dialog between plain text and the block-aware editor. */
  const setRichMode = (enabled: boolean): boolean => {
    const pending = draft();
    if (!pending || pending.rich === enabled) return false;
    if (!enabled) {
      setDraft({ ...pending, rich: false });
      return true;
    }
    setDraft({
      ...pending,
      rich: true,
      richBodyHtml:
        pending.richBodyHtml ??
        `<p>${escapeHtml(pending.commentText ?? "")}</p>`,
    });
    return true;
  };

  const openEdit = (): boolean => {
    if (!canEdit()) return false;
    const selected = getSelectedReviewComment(deps.state());
    return selected ? openEditToId(selected.id) : false;
  };

  const close = (): void => {
    setDraft(null);
    deps.focusInput();
  };

  const submit = (author: string, text: string, richHtml?: string): boolean => {
    const pending = draft();
    if (!pending || deps.isReadOnly()) return false;
    if (pending.mode === "edit" && !canEditId(pending.commentId!)) return false;
    if (pending.mode !== "edit" && !mayWrite()) return false;
    const name =
      pending.mode === "edit"
        ? (pending.commentAuthor?.trim() ?? "")
        : (actor()?.displayName ?? author.trim());
    const blocks =
      richHtml !== undefined ? blocksFromRichHtml(richHtml) : undefined;
    if (richHtml !== undefined && !blocks) return false;
    const body = blocks ? getCommentBlocksText(blocks).trim() : text.trim();
    if (!name || !body || deps.state().document !== pending.snapshot.document) {
      return false;
    }
    // A plain-text no-op still closes; a rich edit can change formatting while
    // keeping the same text projection, so it must go through the transaction.
    if (pending.mode === "edit" && !blocks && pending.commentText === body) {
      close();
      return true;
    }
    const content =
      pending.mode === "edit"
        ? null
        : {
            id: createEditorNodeId("comment"),
            author: name,
            ...(actor() ? { authorId: actor()!.id } : {}),
            text: body,
            date: Date.now(),
          };
    const commentId =
      pending.mode === "edit" ? pending.commentId! : content!.id;
    let succeeded = false;
    // `applyTransactionalState` runs its producer synchronously (see
    // useEditorTransactions), so `succeeded` is valid immediately after the
    // call returns — no deferred/batched state application is expected here.
    deps.applyTransactionalState((current): EditorState => {
      // An external edit or document reload while the dialog is open invalidates
      // the captured anchors. Never write into a newer document accidentally.
      if (deps.isReadOnly() || current.document !== pending.snapshot.document) {
        return current;
      }
      if (
        pending.mode === "edit" &&
        !canEditReviewComment(
          access(),
          current.document.comments?.items[pending.commentId!],
        )
      ) {
        return current;
      }
      if (pending.mode !== "edit" && !mayWrite()) return current;
      let next: EditorState;
      if (pending.mode === "edit") {
        next = blocks
          ? replaceCommentBody(current, pending.commentId!, blocks)
          : editCommentText(current, pending.commentId!, body);
      } else {
        const created =
          pending.mode === "reply"
            ? replyToComment(current, pending.parentId!, content!)
            : insertCommentAtSelection(
                {
                  ...current,
                  selection: pending.snapshot.selection,
                  activeSectionIndex: pending.snapshot.activeSectionIndex,
                  activeZone: pending.snapshot.activeZone,
                  activeFootnoteId: pending.snapshot.activeFootnoteId,
                },
                content!,
              );
        next =
          blocks && created.document !== current.document
            ? replaceCommentBody(created, commentId, blocks)
            : created;
      }
      succeeded = next.document !== current.document;
      if (!succeeded) return next;
      return recordChange(
        current,
        next,
        pending.mode === "new"
          ? "comment-created"
          : pending.mode === "reply"
            ? "comment-replied"
            : "comment-edited",
        commentId,
        name,
        pending.mode === "reply" ? pending.parentId : undefined,
      );
    });
    if (succeeded) {
      if (pending.mode !== "edit") setLastAuthor(name);
      close();
    }
    return succeeded;
  };

  const deleteById = (id: string): boolean => {
    if (!canDeleteId(id)) return false;
    const before = deps.state();
    let changed = false;
    deps.applyTransactionalState((current): EditorState => {
      if (
        deps.isReadOnly() ||
        current.document !== before.document ||
        !canDeleteReviewThread(access(), current.document.comments, id)
      ) {
        return current;
      }
      const next = deleteReviewCommentById(current, id);
      changed = next.document !== current.document;
      return changed
        ? recordChange(current, next, "comment-deleted", id)
        : next;
    });
    return changed;
  };
  const deleteSelected = (): boolean => {
    const selected = getSelectedReviewComment(deps.state());
    return selected ? deleteById(selected.id) : false;
  };
  const resolveById = (id: string, resolved: boolean): boolean => {
    if (!canResolveId(id)) return false;
    const before = deps.state();
    let changed = false;
    deps.applyTransactionalState((current): EditorState => {
      if (
        deps.isReadOnly() ||
        current.document !== before.document ||
        !canEditReviewComment(access(), current.document.comments?.items[id])
      )
        return current;
      const next = setReviewCommentResolvedById(current, id, resolved);
      changed = next.document !== current.document;
      return changed
        ? recordChange(
            current,
            next,
            resolved ? "comment-resolved" : "comment-reopened",
            id,
          )
        : next;
    });
    return changed;
  };
  const resolveSelected = (resolved: boolean): boolean => {
    const selected = getSelectedReviewComment(deps.state());
    return selected ? resolveById(selected.id, resolved) : false;
  };

  return {
    draft,
    lastAuthor,
    panelOpen,
    togglePanel,
    closePanel,
    canCreate,
    canReply,
    canReplyId,
    canEdit,
    canEditId,
    canDeleteId,
    canDeleteSelected,
    deleteSelected,
    deleteById,
    canResolveId,
    canResolveSelected,
    resolveSelected,
    resolveById,
    authorName,
    authorLocked,
    openNew,
    openReply,
    openReplyToId,
    openEdit,
    openEditToId,
    setRichMode,
    close,
    submit,
  };
}

export type EditorCommentComposer = ReturnType<
  typeof createEditorCommentComposer
>;
