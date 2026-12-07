import type { EditorUnderlineStyle } from "@/core/model.js";
import { createSignal, createEffect } from "solid-js";
import type { EditorState, EditorTextStyle } from "@/core/model.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  getCollapsedDirectTextStyle,
  getToolbarStyleState,
} from "@/ui/toolbarStyleState.js";
import type {
  ToolbarStyleState,
  BooleanStyleKey,
} from "@/ui/toolbarStyleState.js";
import type { createEditorCommandsController } from "./EditorCommandsController.js";

type ValueStyleKey =
  | "styleId"
  | "fontFamily"
  | "fontSize"
  | "color"
  | "highlight"
  | "shading"
  | "language"
  | "textEffect"
  | "link"
  | "underlineStyle";

export interface UseEditorStyleProps {
  state: () => EditorState;
  commandsController: () => ReturnType<typeof createEditorCommandsController>;
  clearPreferredColumn: () => void;
  resetTransactionGrouping: () => void;
  focusInput: () => void;
  logger: { info: (msg: string) => void };
}

export function createEditorStyleController(
  deps: UseEditorStyleProps,
): ReturnType<typeof createEditorStyleControllerImpl> {
  return createEditorStyleControllerImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorStyleControllerImpl(deps: UseEditorStyleProps) {
  const [pendingCaretTextStyle, setPendingCaretTextStyle] = createSignal<
    EditorTextStyle | undefined
  >(undefined);

  const clearPendingCaretTextStyle = (): void => {
    setPendingCaretTextStyle(undefined);
  };

  createEffect((): void => {
    if (!isSelectionCollapsed(deps.state().selection)) {
      clearPendingCaretTextStyle();
    }
  });

  const updatePendingCaretTextStyleValue = <K extends ValueStyleKey>(
    key: K,
    value: EditorTextStyle[K] | null,
  ): void => {
    setPendingCaretTextStyle((current): EditorTextStyle | undefined => {
      const next = { ...(current ?? {}) } as Record<string, unknown>;
      if (value === null || value === undefined || value === "") {
        delete next[key];
      } else {
        next[key] = value;
      }
      return Object.keys(next).length > 0
        ? (next as EditorTextStyle)
        : undefined;
    });
  };

  const updatePendingCaretBooleanStyle = (
    key: BooleanStyleKey,
    enabled: boolean,
  ): void => {
    setPendingCaretTextStyle((current): EditorTextStyle => {
      const next = { ...(current ?? {}) } as Record<string, unknown>;
      next[key] = enabled;
      if (key === "superscript" && enabled) {
        next.subscript = false;
      }
      if (key === "subscript" && enabled) {
        next.superscript = false;
      }
      return next as EditorTextStyle;
    });
  };

  const toolbarStyleState = (): ToolbarStyleState => {
    const resolved = getToolbarStyleState(deps.state());
    const pending = pendingCaretTextStyle();
    if (!isSelectionCollapsed(deps.state().selection) || !pending) {
      return resolved;
    }

    return {
      ...resolved,
      bold: pending.bold ?? resolved.bold,
      italic: pending.italic ?? resolved.italic,
      underline: pending.underline ?? resolved.underline,
      underlineStyle:
        pending.underlineStyle !== undefined
          ? String(pending.underlineStyle ?? "")
          : resolved.underlineStyle,
      strike: pending.strike ?? resolved.strike,
      superscript: pending.superscript ?? resolved.superscript,
      subscript: pending.subscript ?? resolved.subscript,
      noProof: pending.noProof ?? resolved.noProof,
      fontFamily: pending.fontFamily ?? resolved.fontFamily,
      language: pending.language
        ? (pending.language.value ?? "")
        : resolved.language,
      languageMixed: pending.language ? false : resolved.languageMixed,
      fontSize:
        pending.fontSize !== undefined && pending.fontSize !== null
          ? String(pending.fontSize)
          : resolved.fontSize,
      color: pending.color ?? resolved.color,
      highlight: pending.highlight ?? resolved.highlight,
      textShading: pending.shading ?? resolved.textShading,
      link: pending.link ?? resolved.link,
      characterStyleId:
        pending.styleId !== undefined && pending.styleId !== null
          ? String(pending.styleId)
          : resolved.characterStyleId,
    };
  };

  const applyToolbarValueStyleCommand = <K extends ValueStyleKey>(
    key: K,
    value: EditorTextStyle[K] | null,
  ): void => {
    if (isSelectionCollapsed(deps.state().selection)) {
      deps.logger.info(`setPendingStyle:${key}=${JSON.stringify(value)}`);
      deps.clearPreferredColumn();
      deps.resetTransactionGrouping();
      updatePendingCaretTextStyleValue(key, value);
      deps.focusInput();
      return;
    }

    deps.commandsController().applyValueStyleCommand(key, value);
  };

  const applyToolbarBooleanStyleCommand = (key: BooleanStyleKey): void => {
    if (isSelectionCollapsed(deps.state().selection)) {
      const nextValue = !toolbarStyleState()[key];
      deps.logger.info(`setPendingStyle:${key}=${JSON.stringify(nextValue)}`);
      deps.clearPreferredColumn();
      deps.resetTransactionGrouping();
      updatePendingCaretBooleanStyle(key, nextValue);
      deps.focusInput();
      return;
    }

    deps.commandsController().applyBooleanStyleCommand(key);
  };

  const applyToolbarUnderlineStyleCommand = (
    style: EditorUnderlineStyle | null,
  ): void => {
    if (isSelectionCollapsed(deps.state().selection)) {
      deps.clearPreferredColumn();
      deps.resetTransactionGrouping();
      setPendingCaretTextStyle((current) => ({
        ...current,
        underline: style !== null,
        underlineStyle: style === "single" ? null : style,
      }));
      deps.focusInput();
      return;
    }
    deps.commandsController().applyUnderlineStyleCommand(style);
  };

  const setPendingProofingLanguage = (language: string | null): void => {
    const directLanguage = getCollapsedDirectTextStyle(deps.state())?.language;
    setPendingCaretTextStyle((current) => {
      const nextLanguage = {
        ...(current?.language ?? directLanguage ?? {}),
      };
      if (language === null) delete nextLanguage.value;
      else nextLanguage.value = language;
      // An empty object is intentional: it clears the inherited primary tag
      // for subsequent typing instead of revealing the old direct run value.
      return { ...current, language: nextLanguage };
    });
    deps.clearPreferredColumn();
    deps.resetTransactionGrouping();
    deps.focusInput();
  };

  return {
    pendingCaretTextStyle,
    clearPendingCaretTextStyle,
    setPendingProofingLanguage,
    toolbarStyleState,
    applyToolbarValueStyleCommand,
    applyToolbarUnderlineStyleCommand,
    applyToolbarBooleanStyleCommand,
  };
}
