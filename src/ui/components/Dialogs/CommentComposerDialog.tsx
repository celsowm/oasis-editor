import { createEffect, createSignal, Show, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import { TextField } from "@/ui/public/TextField.js";
import { TextAreaField } from "@/ui/public/TextAreaField.js";
import { Text } from "@/ui/public/Text.js";
import { Button } from "@/ui/public/Button.js";
import type { EditorCommentComposer } from "@/ui/app/createEditorCommentComposer.js";
import { Dialog } from "./Dialog.js";

export interface CommentComposerDialogProps {
  composer: EditorCommentComposer;
}

/** Dialog state is local to the mounted editor. */
export function CommentComposerDialog(
  props: CommentComposerDialogProps,
): JSX.Element {
  const t = useI18n();
  const [author, setAuthor] = createSignal("");
  const [body, setBody] = createSignal("");
  const [richHtml, setRichHtml] = createSignal("");
  const [richText, setRichText] = createSignal("");
  let bodyRef: HTMLTextAreaElement | undefined;
  let richRef: HTMLDivElement | undefined;
  let lastDraftKey: string | undefined;
  const pending = props.composer.draft;
  const isRich = (): boolean => pending()?.rich === true;
  const valid = (): boolean =>
    (pending()?.mode === "edit" || author().trim().length > 0) &&
    (isRich() ? richText().trim().length > 0 : body().trim().length > 0);
  const submit = (): void => {
    if (!valid()) return;
    if (isRich()) {
      props.composer.submit(author(), richText(), richHtml());
    } else {
      props.composer.submit(author(), body());
    }
  };
  const format = (command: "bold" | "italic"): void => {
    if (!richRef) return;
    richRef.focus();
    document.execCommand(command);
    setRichHtml(richRef.innerHTML);
    setRichText(richRef.textContent ?? "");
  };
  const toggleRich = (): void => {
    if (isRich()) {
      setBody(richText());
      props.composer.setRichMode(false);
      return;
    }
    if (props.composer.setRichMode(true)) {
      setRichHtml(pending()?.richBodyHtml ?? "");
      queueMicrotask(() => richRef?.focus());
    }
  };

  // Only initialize on a new draft: switching editor modes must not discard
  // what the user has already typed into the other editor.
  createEffect((): void => {
    const current = pending();
    if (!current) {
      lastDraftKey = undefined;
      return;
    }
    const key = `${current.mode}:${current.commentId ?? current.parentId ?? "new"}`;
    if (key === lastDraftKey) return;
    lastDraftKey = key;
    setAuthor(
      current.mode === "edit"
        ? (current.commentAuthor ?? "")
        : props.composer.authorName(),
    );
    setBody(current.mode === "edit" ? (current.commentText ?? "") : "");
    setRichText(current.commentText ?? "");
    const html = current.richBodyHtml ?? "";
    setRichHtml(html);
    queueMicrotask((): void => {
      if (current.rich && richRef) {
        richRef.innerHTML = html;
      } else {
        bodyRef?.focus();
      }
    });
  });

  return (
    <Dialog
      isOpen={pending() !== null}
      title={t(
        pending()?.mode === "edit"
          ? "toolbar.editComment"
          : pending()?.mode === "reply"
            ? "toolbar.replyComment"
            : "toolbar.newComment",
      )}
      onClose={props.composer.close}
      footer={
        <>
          <Button
            onClick={props.composer.close}
            data-testid="comment-composer-cancel"
          >
            {t("generic.cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={!valid()}
            onClick={submit}
            data-testid="comment-composer-submit"
          >
            {t("generic.save")}
          </Button>
        </>
      }
    >
      <div class="oasis-editor-comment-composer">
        <Show when={pending()?.mode === "reply"}>
          <div
            class="oasis-editor-comment-composer-parent"
            data-testid="comment-reply-context"
          >
            <Text as="strong">
              {t("comment.replyTo")} {pending()?.parentAuthor}
            </Text>
            <Text as="p">{pending()?.parentText}</Text>
          </div>
        </Show>
        <TextField
          label={t("comment.author")}
          value={author()}
          onChange={setAuthor}
          maxLength={150}
          required
          disabled={pending()?.mode === "edit" || props.composer.authorLocked()}
          data-testid="comment-composer-author"
        />
        <Show
          when={isRich()}
          fallback={
            <TextAreaField
              ref={bodyRef}
              label={t("comment.body")}
              controlClass="oasis-editor-comment-composer-textarea"
              value={body()}
              onChange={setBody}
              onKeyDown={(e): void => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={5}
              maxLength={20000}
              placeholder={t("comment.placeholder")}
              data-testid="comment-composer-body"
            />
          }
        >
          <div class="oasis-editor-comment-rich-label">
            {t("comment.richBody")}
          </div>
          <div class="oasis-editor-comment-rich-toolbar">
            <Button
              size="sm"
              variant="ghost"
              onMouseDown={(e): void => e.preventDefault()}
              onClick={(): void => format("bold")}
              data-testid="comment-composer-bold"
            >
              {t("toolbar.bold")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onMouseDown={(e): void => e.preventDefault()}
              onClick={(): void => format("italic")}
              data-testid="comment-composer-italic"
            >
              {t("toolbar.italic")}
            </Button>
          </div>
          <div
            ref={richRef}
            role="textbox"
            aria-label={t("comment.richBody")}
            contentEditable
            class="oasis-editor-comment-composer-rich"
            data-testid="comment-composer-rich-body"
            onInput={(e): void => {
              setRichHtml(e.currentTarget.innerHTML);
              setRichText(e.currentTarget.textContent ?? "");
            }}
          />
        </Show>
        <Button
          size="sm"
          variant="ghost"
          onClick={toggleRich}
          data-testid="comment-composer-rich-toggle"
        >
          {t(isRich() ? "comment.plainToggle" : "comment.richToggle")}
        </Button>
      </div>
    </Dialog>
  );
}
