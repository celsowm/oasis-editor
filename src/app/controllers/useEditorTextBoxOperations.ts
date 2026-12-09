import { type EditorState, getRunTextBox } from "@/core/model.js";
import {
  getSelectedTextBoxRotation,
  getSelectedTextBoxRun,
  resizeSelectedTextBox,
  rotateSelectedTextBox,
} from "@/core/commands/textBox.js";
import { getMaxInlineImageWidth } from "@/ui/imageGeometry.js";
import { resolveTextBoxRenderHeight } from "@/ui/canvas/textBoxRenderHeight.js";
import type { ResizeHandleDirection } from "@/ui/resizeGeometry.js";
import type { EditorLogger } from "@/utils/logger.js";
import type { EditorHistoryState } from "@/ui/editorHistory.js";
import { createResizeSession } from "./createResizeSession.js";
import { createRotateSession } from "./createRotateSession.js";

export interface EditorTextBoxOperationsDeps {
  state: EditorState;
  surfaceRef: () => HTMLDivElement | undefined;
  applyState: (next: EditorState) => void;
  updateHistoryState: (
    updater: (current: EditorHistoryState) => EditorHistoryState,
  ) => void;
  focusInput: () => void;
  cloneState: (source: EditorState) => EditorState;
  logger: EditorLogger;
  /** Visual zoom factor `z`; resize pointer deltas are divided by it. */
  zoomFactor?: () => number;
}

export function createEditorTextBoxOperations(
  deps: EditorTextBoxOperationsDeps,
): ReturnType<typeof createEditorTextBoxOperationsImpl> {
  return createEditorTextBoxOperationsImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorTextBoxOperationsImpl(deps: EditorTextBoxOperationsDeps) {
  const getSelectedTextBoxSize = (
    current: EditorState,
  ): { width: number; height: number } | null => {
    const selected = getSelectedTextBoxRun(current);
    const textBox = selected && getRunTextBox(selected.run);
    if (!textBox) {
      return null;
    }
    return {
      width: textBox.width,
      // Start the drag from the height actually painted on screen. For an
      // auto-fit box that is its content height, not the stored height, so the
      // box doesn't jump on the first pointer move.
      height: resolveTextBoxRenderHeight(textBox, current, 0),
    };
  };

  const resizeSession = createResizeSession(
    {
      label: "text box",
      getSelected: getSelectedTextBoxSize,
      getRotation: (current): number => getSelectedTextBoxRotation(current),
      applyResize: (
        current,
        width,
        height,
        direction,
        centerShift,
      ): EditorState =>
        resizeSelectedTextBox(current, width, height, {
          handleDirection: direction,
          centerShift,
        }),
      // Cap growth at the page/cell content width, but never below the box's
      // current width so an already-wide floating box isn't clamped smaller on
      // the first pointer move.
      getMaxWidth: (current, paragraphId): number => {
        const contentMax = getMaxInlineImageWidth(
          deps.surfaceRef(),
          current.document,
          paragraphId,
          current.activeSectionIndex ?? 0,
        );
        const selected = getSelectedTextBoxSize(current);
        return selected ? Math.max(contentMax, selected.width) : contentMax;
      },
    },
    {
      state: deps.state,
      applyState: deps.applyState,
      updateHistoryState: deps.updateHistoryState,
      cloneState: deps.cloneState,
      focusInput: deps.focusInput,
      logger: deps.logger,
      zoomFactor: deps.zoomFactor,
    },
  );

  const rotateSession = createRotateSession(
    {
      label: "text box",
      getRotation: (current): number => getSelectedTextBoxRotation(current),
      applyRotate: (current, rotation): EditorState =>
        rotateSelectedTextBox(current, rotation),
    },
    {
      state: deps.state,
      applyState: deps.applyState,
      updateHistoryState: deps.updateHistoryState,
      cloneState: deps.cloneState,
      focusInput: deps.focusInput,
      logger: deps.logger,
    },
  );

  const handleTextBoxResizeHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    direction: ResizeHandleDirection,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    resizeSession.start(
      paragraphId,
      paragraphOffset,
      direction,
      event,
      deps.state,
    );
  };

  const handleTextBoxRotateHandlePointerDown = (
    paragraphId: string,
    paragraphOffset: number,
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    rotateSession.start(paragraphId, paragraphOffset, event, deps.state);
  };

  return {
    handleTextBoxResizeHandlePointerDown,
    handleTextBoxRotateHandlePointerDown,
    stopTextBoxResize: resizeSession.stop,
    stopTextBoxRotate: rotateSession.stop,
  };
}
