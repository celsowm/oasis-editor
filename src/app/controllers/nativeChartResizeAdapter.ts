import type { EditorState } from "@/core/model.js";
import type { ResizeSessionAdapter } from "./createResizeSession.js";
import {
  canResizeSelectedNativeChart,
  getResizableNativeChart,
  resizeSelectedNativeChart,
} from "@/core/commands/nativeChartResize.js";

function frame(width: number, height: number) {
  return { center: { x: 0, y: 0 }, width, height, rotationDeg: 0 };
}

export function canResizeChartTo(
  state: EditorState,
  width: number,
  height: number,
): boolean {
  return canResizeSelectedNativeChart(state, width, height);
}

/** Inline charts reflow on commit; they never acquire floating offsets. */
export function createNativeChartResizeAdapter(
  getMaxWidth: ResizeSessionAdapter["getMaxWidth"],
): ResizeSessionAdapter {
  return {
    label: "chart",
    getSelected: (state) => {
      const selected = getResizableNativeChart(state);
      if (!selected) return null;
      if (selected.run.kind === "opaque") {
        const { width, height } = selected.run.opaque;
        return { width, height };
      }
      if (selected.run.kind === "nativeChart") {
        const { width, height } = selected.run.nativeChart;
        return { width, height };
      }
      return null;
    },
    canPreviewResize: canResizeChartTo,
    applyResize: (state, width, height) =>
      resizeSelectedNativeChart(state, frame(width, height)),
    getMaxWidth,
  };
}
