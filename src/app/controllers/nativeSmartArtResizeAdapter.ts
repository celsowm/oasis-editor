import type { ResizeSessionAdapter } from "./createResizeSession.js";
import { getSelectedAuthoredSmartArt } from "@/core/commands/nativeSmartArtSelection.js";
import { resizeSelectedNativeSmartArtTo } from "@/core/commands/nativeSmartArt.js";

export function createNativeSmartArtResizeAdapter(
  getMaxWidth: ResizeSessionAdapter["getMaxWidth"],
): ResizeSessionAdapter {
  return {
    label: "smartArt",
    getSelected: (state) => {
      const selected = getSelectedAuthoredSmartArt(state);
      return selected?.run.kind === "nativeSmartArt"
        ? {
            width: selected.run.nativeSmartArt.width,
            height: selected.run.nativeSmartArt.height,
          }
        : null;
    },
    canPreviewResize: (state, width, height) =>
      Boolean(getSelectedAuthoredSmartArt(state)) &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width >= 1 &&
      height >= 1 &&
      width <= 4096 &&
      height <= 4096,
    applyResize: (state, width, height) =>
      resizeSelectedNativeSmartArtTo(state, { width, height }),
    getMaxWidth,
  };
}
