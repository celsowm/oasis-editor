import { getSelectedSourceBackedSmartArt } from "@/core/commands/nativeSmartArtSourceText.js";
import {
  hitTestSmartArtNode,
  layoutNativeSmartArt,
} from "@/ooxml/word/nativeSmartArtLayout.js";
import { createNativeSmartArtResizeAdapter } from "@/app/controllers/nativeSmartArtResizeAdapter.js";
import {
  getSelectedAuthoredSmartArt,
  getSelectedEditableSmartArt,
  getSelectedSmartArtNodeId,
  selectSmartArtNode,
  stepSelectedSmartArtNode,
} from "@/core/commands/nativeSmartArtSelection.js";
import {
  createDiagramResize,
  diagramElementStep,
  resolveDiagramBox,
  type DiagramBox,
  type DiagramInteractionDeps,
} from "./diagramInteraction.js";

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createSmartArtInteraction(deps: DiagramInteractionDeps) {
  const { state, caretBox, applyState, focusInput } = deps;
  const selectedSmartArtBox = ():
    (DiagramBox & { sourceBacked: boolean }) | null => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const authored = getSelectedAuthoredSmartArt(state);
    const selected = authored ?? getSelectedSourceBackedSmartArt(state);
    const sourceBacked = !authored;
    const snapshot = deps.getSnapshot();
    if (!selected || !snapshot) return null;

    const box = resolveDiagramBox(
      snapshot,
      snapshot.inlineSmartArts,
      selected,
      deps.caretHint(),
      sourceBacked ? undefined : deps.dragPreviewStore,
    );
    return box ? { ...box, sourceBacked } : null;
  };
  // The resize overlay captures the pointer. Its body must hit-test the same diagram scene rather than falling through to
  // chart handlers or interpreting unscaled CSS coordinates as local pixels.
  const selectSmartArtNodeAtOverlay = (
    event: PointerEvent & { currentTarget: HTMLElement },
  ): void => {
    const selected = getSelectedAuthoredSmartArt(state);
    const box = selectedSmartArtBox();
    if (selected?.run.kind !== "nativeSmartArt" || !box || deps.isReadOnly())
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const local = {
      x: ((event.clientX - rect.left) * box.width) / rect.width,
      y: ((event.clientY - rect.top) * box.height) / rect.height,
    };
    const scene = layoutNativeSmartArt(
      selected.run.nativeSmartArt.model,
      box.width,
      box.height,
    );
    const hit = hitTestSmartArtNode(scene, local);
    applyState(selectSmartArtNode(state, hit?.id));
    focusInput();
  };

  const handleKey = (event: KeyboardEvent): boolean => {
    // Node selection is view-only. Give keyboard users the same node walk
    // without hijacking arrow keys in the toolbar's text/number inputs.
    const target = event.target instanceof HTMLElement ? event.target : null;
    const editingField =
      target?.closest("input,textarea,select,[contenteditable=true]") &&
      target?.getAttribute("data-testid") !== "editor-input";

    if (
      editingField ||
      deps.isReadOnly() ||
      !getSelectedEditableSmartArt(state)?.selected
    )
      return false;
    const current = getSelectedSmartArtNodeId(state);
    if (current && event.key === "Escape") {
      applyState(selectSmartArtNode(state, undefined));
      return true;
    }
    const step = diagramElementStep(event, Boolean(current));
    if (!step) return false;
    const next = stepSelectedSmartArtNode(state, step);
    if (!next.smartArtNodeSelection) return false;
    applyState(next);
    return true;
  };
  const resize = createDiagramResize(
    deps,
    createNativeSmartArtResizeAdapter,
    () => {
      const box = selectedSmartArtBox();
      return box && !box.sourceBacked && getSelectedAuthoredSmartArt(state)
        ? box
        : null;
    },
  );
  return {
    selectedSmartArtBox,
    selectSmartArtNodeAtOverlay,
    handleKey,
    startSmartArtResize: resize.start,
    stopResize: resize.stop,
  };
}
