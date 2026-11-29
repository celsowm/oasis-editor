import { For, createEffect, createSignal, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { EditorMathExpression } from "@/core/model.js";
import { EMPTY_EDITOR_MATH_EXPRESSION } from "@/core/model.js";
import { parseLinearMath, serializeLinearMath } from "@/core/math/linear.js";
import {
  MATH_TEMPLATES,
  copyRange,
  cursorFromLinearOffset,
  deleteRange,
  findTemplate,
  flattenMathNodes,
  insertTemplate,
  mathAccessibleText,
  moveCursor,
  pasteClipboard,
  type MathClipboard,
  type MathCursor,
  type MathEditResult,
  type MathSlot,
} from "@/core/math/mathEditing.js";
import { DOMParser } from "@xmldom/xmldom";
import { serializeMathExpression } from "@/export/docx/text/mathXml.js";
import { MATH_NS, parseMathExpression } from "@/import/docx/math.js";
import { Button } from "@/ui/public/Button.js";
import { Dialog } from "./Dialog.js";

export interface EquationDialogProps {
  isOpen: boolean;
  initial?: EditorMathExpression;
  onClose: () => void;
  onApply: (expression: EditorMathExpression) => void;
}

export function EquationDialog(props: EquationDialogProps): JSX.Element {
  const t = useI18n();
  const [linear, setLinear] = createSignal("");
  const [expression, setExpression] = createSignal<EditorMathExpression>(
    EMPTY_EDITOR_MATH_EXPRESSION,
  );
  const [cursor, setCursor] = createSignal<MathCursor>({ slot: 0, offset: 0 });
  const [clipboard, setClipboard] = createSignal<MathClipboard>();
  let textarea: HTMLTextAreaElement | undefined;

  createEffect((): void => {
    if (!props.isOpen) return;
    const initial = props.initial ?? EMPTY_EDITOR_MATH_EXPRESSION;
    setExpression(initial);
    setLinear(serializeLinearMath(initial));
    setCursor({ slot: 0, offset: 0 });
  });

  const applyResult = (result: MathEditResult): void => {
    setExpression(result.expression);
    setLinear(serializeLinearMath(result.expression));
    setCursor(result.cursor);
    queueMicrotask((): void => {
      textarea?.focus();
    });
  };

  const updateLinear = (value: string): void => {
    const next = parseLinearMath(value);
    setLinear(value);
    setExpression(next);
  };

  const syncCursorFromTextarea = (): void => {
    if (!textarea) return;
    const next = cursorFromLinearOffset(
      expression(),
      textarea.selectionStart ?? 0,
    );
    setCursor(next);
  };

  const slotAtCursor = (): MathSlot | undefined =>
    flattenMathNodes(expression().children)[cursor().slot];

  const insertStructure = (id: string): void => {
    const template = findTemplate(id);
    if (!template) return;
    applyResult(insertTemplate(expression(), cursor(), template));
  };

  const deleteAtCursor = (): void => {
    const slot = slotAtCursor();
    if (!slot) return;
    const end =
      slot.kind === "structure"
        ? slot.text.length
        : Math.min(slot.text.length, cursor().offset + 1);
    applyResult(
      deleteRange(expression(), {
        from: cursor(),
        to: { slot: cursor().slot, offset: end },
      }),
    );
  };

  /** OMML is the rich clipboard flavour; linear/plain remain fallbacks. */
  const parseClipboardText = (value: string): MathClipboard | undefined => {
    const trimmed = value.trim();
    if (trimmed.startsWith("<m:oMath")) {
      try {
        const wrapped = `<root xmlns:m="${MATH_NS}">${trimmed}</root>`;
        const document = new DOMParser().parseFromString(wrapped, "text/xml");
        const element = document.documentElement?.firstChild;
        if (!element || element.nodeType !== element.ELEMENT_NODE)
          return undefined;
        const parsed = parseMathExpression(
          element as Parameters<typeof parseMathExpression>[0],
        );
        if (parsed.children.length === 0) return undefined;
        return {
          nodes: parsed.children,
          linear: serializeLinearMath(parsed),
          plain: mathAccessibleText(parsed),
          omml: serializeMathExpression(parsed),
        };
      } catch {
        return undefined;
      }
    }
    const parsed = parseLinearMath(value);
    if (parsed.children.length === 0) return undefined;
    return {
      nodes: parsed.children,
      linear: value,
      plain: mathAccessibleText(parsed),
      omml: serializeMathExpression(parsed),
    };
  };

  const copyAtCursor = (): void => {
    const slot = slotAtCursor();
    if (!slot) return;
    const end =
      slot.kind === "structure"
        ? slot.text.length
        : Math.min(slot.text.length, cursor().offset + 1);
    const copied = copyRange(expression(), {
      from: cursor(),
      to: { slot: cursor().slot, offset: end },
    });
    const rich: MathClipboard = {
      ...copied,
      omml: serializeMathExpression({
        version: 1,
        children: copied.nodes,
      }),
    };
    setClipboard(rich);
    void navigator.clipboard
      ?.writeText(rich.omml ?? rich.linear ?? rich.plain)
      .catch(() => {});
  };

  const pasteAtCursor = (): void => {
    const stored = clipboard();
    if (stored) {
      applyResult(pasteClipboard(expression(), cursor(), stored));
      return;
    }
    void navigator.clipboard
      ?.readText()
      .then((text): void => {
        const parsed = parseClipboardText(text);
        if (!parsed) return;
        setClipboard(parsed);
        applyResult(pasteClipboard(expression(), cursor(), parsed));
      })
      .catch(() => {});
  };

  const moveSlot = (direction: "up" | "down"): void => {
    setCursor(moveCursor(expression(), cursor(), direction));
  };

  return (
    <Dialog
      isOpen={props.isOpen}
      title={t("dialog.equation.title")}
      onClose={props.onClose}
      size="lg"
      closeOnOverlayClick={false}
      class="oasis-editor-equation-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={props.onClose}>
            {t("generic.cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={(): void => props.onApply(expression())}
            data-testid="editor-equation-apply"
          >
            {t("dialog.equation.insert")}
          </Button>
        </>
      }
    >
      <div class="oasis-editor-equation-editor">
        <div
          class="oasis-editor-equation-palette"
          aria-label={t("dialog.equation.structures")}
        >
          <For each={MATH_TEMPLATES}>
            {(template): JSX.Element => (
              <button
                type="button"
                title={t("dialog.equation.insertStructure")}
                onClick={(): void => insertStructure(template.id)}
                data-testid="editor-equation-template"
                data-template={template.id}
              >
                {template.label}
              </button>
            )}
          </For>
        </div>
        <label class="oasis-editor-equation-linear">
          <span>{t("dialog.equation.linear")}</span>
          <textarea
            ref={textarea}
            value={linear()}
            spellcheck={false}
            onInput={(event): void => {
              updateLinear(event.currentTarget.value);
              syncCursorFromTextarea();
            }}
            onSelect={syncCursorFromTextarea}
            onKeyUp={syncCursorFromTextarea}
            onClick={syncCursorFromTextarea}
            data-testid="editor-equation-linear"
          />
        </label>
        <div class="oasis-editor-equation-actions">
          <button
            type="button"
            onClick={(): void => moveSlot("up")}
            aria-label="Previous structure"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={(): void => moveSlot("down")}
            aria-label="Next structure"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={deleteAtCursor}
            data-testid="editor-equation-delete"
          >
            {t("dialog.equation.delete")}
          </button>
          <button
            type="button"
            onClick={copyAtCursor}
            data-testid="editor-equation-copy"
          >
            {t("dialog.equation.copy")}
          </button>
          <button
            type="button"
            onClick={pasteAtCursor}
            data-testid="editor-equation-paste"
          >
            {t("dialog.equation.paste")}
          </button>
        </div>
        <div
          class="oasis-editor-equation-structure-list"
          role="listbox"
          aria-label={t("dialog.equation.structureList")}
        >
          <For each={flattenMathNodes(expression().children)}>
            {(slot, index): JSX.Element => (
              <button
                type="button"
                role="option"
                aria-selected={cursor().slot === index()}
                classList={{ selected: cursor().slot === index() }}
                onClick={(): void => {
                  setCursor({ slot: index(), offset: 0 });
                }}
                data-testid="editor-equation-slot"
              >
                {slot.label || "□"}
              </button>
            )}
          </For>
        </div>
        <div
          class="oasis-editor-equation-preview"
          aria-live="polite"
          data-testid="editor-equation-preview"
        >
          {serializeLinearMath(expression()) || t("dialog.equation.empty")}
        </div>
        <div
          class="oasis-editor-equation-accessible"
          aria-label={t("dialog.equation.accessible")}
          data-testid="editor-equation-accessible"
        >
          {mathAccessibleText(expression())}
        </div>
      </div>
    </Dialog>
  );
}
