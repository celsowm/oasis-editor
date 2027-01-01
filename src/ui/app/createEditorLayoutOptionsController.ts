import { MERGE_KEYS, type MergeKey } from "@/core/transactionMergeKeys.js";
import type { EditorState } from "@/core/model.js";
import { getRunImage, resolveImageSrc } from "@/core/model.js";
import {
  getSelectedImageRun,
  getSelectedImageWrapPreset,
  isSelectedImageFixedPosition,
  setSelectedImageFixedPosition,
  setImageWrapPolygon,
  setSelectedImageWrapPreset,
} from "@/core/commands/image.js";
import { getSelectedFloatingObjectRun } from "@/core/commands/floatingObjectRun.js";
import {
  getSelectedFloatingWrapPreset,
  isSelectedFloatingFixedPosition,
  setSelectedFloatingFixedPosition,
  setSelectedFloatingWrapPreset,
} from "@/core/commands/floatingAlignCommands.js";
import {
  getSelectedTextBoxRun,
  getSelectedTextBoxWrapPreset,
  isSelectedTextBoxFixedPosition,
  setSelectedTextBoxFixedPosition,
  setSelectedTextBoxWrapPreset,
} from "@/core/commands/textBox.js";
import {
  breakSelectedTextBoxLink,
  getTextBoxLinkOptions,
  linkSelectedTextBox,
  type TextBoxLinkOptions,
} from "@/core/commands/textBoxLinks.js";
import type { WrapPreset } from "@/core/commands/floatingLayout.js";
import type { CapturedPlacement } from "@/core/commands/floatingReference.js";
import { getCachedCanvasImage } from "@/ui/canvas/canvasImageCache.js";
import { traceImageAlphaContour } from "@/ui/canvas/imageContour.js";
import type { LayoutOptionsOverlay } from "@/ui/editorUiTypes.js";

export interface EditorLayoutOptionsControllerDeps {
  state: () => EditorState;
  resetTransactionGrouping: () => void;
  applyTransactionalState: (
    transform: (current: EditorState) => EditorState,
    options?: { mergeKey?: MergeKey },
  ) => void;
  focusInput: () => void;
  /**
   * Resolved placement of the selected floating object plus its reference
   * origins, used to keep the object in place when switching
   * Move with Text ↔ Fix Position on Page (OT-B06).
   */
  captureSelectedPlacement?: () => CapturedPlacement | null;
}

/**
 * Builds the Layout Options overlay controller (Word-style text-wrapping popup
 * for the selected image / text box). Extracted from `OasisEditorApp` so the
 * composition root does not carry per-feature operation logic (S1). See
 * [[layout-options-feature]].
 */
export function createEditorLayoutOptionsController(
  deps: EditorLayoutOptionsControllerDeps,
): LayoutOptionsOverlay {
  const {
    state,
    resetTransactionGrouping,
    applyTransactionalState,
    focusInput,
  } = deps;

  const captureSelectedPlacement = (): CapturedPlacement | null =>
    deps.captureSelectedPlacement?.() ?? null;

  type LayoutOptionsTarget = "image" | "textBox" | "nativeChart";

  const layoutOptionsTarget = (): LayoutOptionsTarget | null => {
    if (getSelectedImageRun(state())) return "image";
    if (getSelectedTextBoxRun(state())) return "textBox";
    const selected = getSelectedFloatingObjectRun(state());
    if (selected?.run.kind === "nativeChart") return "nativeChart";
    return null;
  };

  const applyLayoutOptionPatch = (
    mergeKey: MergeKey,
    apply: (current: EditorState, target: LayoutOptionsTarget) => EditorState,
  ): void => {
    const target = layoutOptionsTarget();
    if (!target) return;
    resetTransactionGrouping();
    applyTransactionalState((current): EditorState => apply(current, target), {
      mergeKey,
    });
    focusInput();
  };

  // After switching an image to tight/through, auto-trace its alpha contour (if
  // it has none yet) and store it. Mirrors the async-font → relayout pattern.
  const ensureImageWrapContour = (runId: string, src: string): void => {
    const resolved = resolveImageSrc(state().document, src);
    const applyContour = (img: HTMLImageElement): void => {
      const polygon = traceImageAlphaContour(img);
      applyTransactionalState(
        (current): EditorState => setImageWrapPolygon(current, runId, polygon),
        { mergeKey: MERGE_KEYS.layoutWrapPolygon },
      );
    };
    const img = getCachedCanvasImage(resolved, (): void => {
      if (img.naturalWidth > 0) applyContour(img);
    });
    if (img.complete && img.naturalWidth > 0) {
      applyContour(img);
    }
  };

  const applyLink = (
    transform: (current: EditorState) => EditorState,
  ): void => {
    resetTransactionGrouping();
    applyTransactionalState(transform);
    focusInput();
  };

  return {
    textBoxLinks: (): TextBoxLinkOptions => getTextBoxLinkOptions(state()),
    linkTextBox: (targetRunId): void =>
      applyLink((current) => linkSelectedTextBox(current, targetRunId)),
    breakTextBoxLink: (): void => applyLink(breakSelectedTextBoxLink),
    target: layoutOptionsTarget,
    preset: (): WrapPreset | null => {
      const target = layoutOptionsTarget();
      if (target === "image") return getSelectedImageWrapPreset(state());
      if (target === "textBox") return getSelectedTextBoxWrapPreset(state());
      if (target === "nativeChart") {
        return getSelectedFloatingWrapPreset(state());
      }
      return null;
    },
    fixedPosition: (): boolean => {
      const target = layoutOptionsTarget();
      if (target === "image") return isSelectedImageFixedPosition(state());
      if (target === "textBox") return isSelectedTextBoxFixedPosition(state());
      if (target === "nativeChart") {
        return isSelectedFloatingFixedPosition(state());
      }
      return false;
    },
    setPreset: (preset: WrapPreset): void => {
      applyLayoutOptionPatch(
        MERGE_KEYS.layoutWrapPreset,
        (current, target): EditorState =>
          target === "image"
            ? setSelectedImageWrapPreset(current, preset)
            : target === "textBox"
              ? setSelectedTextBoxWrapPreset(current, preset)
              : setSelectedFloatingWrapPreset(current, preset),
      );
      if (preset === "tight" || preset === "through") {
        const selected = getSelectedImageRun(state());
        const image = selected && getRunImage(selected.run);
        if (image && !image.wrapPolygon) {
          ensureImageWrapContour(selected!.run.id, image.src);
        }
      }
    },
    setFixedPosition: (fixed: boolean): void => {
      // Capture the current placement *before* the toggle, from the same
      // layout revision, so the new reference offset preserves the position.
      const placement = captureSelectedPlacement() ?? undefined;
      applyLayoutOptionPatch(
        MERGE_KEYS.layoutFixedPosition,
        (current, target): EditorState =>
          target === "image"
            ? setSelectedImageFixedPosition(current, fixed, placement)
            : target === "textBox"
              ? setSelectedTextBoxFixedPosition(current, fixed, placement)
              : setSelectedFloatingFixedPosition(current, fixed, placement),
      );
    },
  };
}
