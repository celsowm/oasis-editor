import type { EditorState } from "@/core/model.js";
import type { ResizeSessionAdapter } from "./createResizeSession.js";
import {
  getResizableNativeChart,
  resizeSelectedNativeChart,
} from "@/core/commands/nativeChartResize.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";

function frame(width: number, height: number) {
  return { center: { x: 0, y: 0 }, width, height, rotationDeg: 0 };
}

export function canResizeChartTo(
  state: EditorState,
  width: number,
  height: number,
): boolean {
  const selected = getResizableNativeChart(state);
  return Boolean(
    selected?.run.kind === "opaque" &&
    planNativeChartResize(
      state.document.sourcePackage,
      selected.run.opaque,
      frame(width, height),
    ).kind === "planned",
  );
}

/** Inline charts reflow on commit; they never acquire floating offsets. */
export function createNativeChartResizeAdapter(
  getMaxWidth: ResizeSessionAdapter["getMaxWidth"],
): ResizeSessionAdapter {
  return {
    label: "chart",
    getSelected: (state) => {
      const selected = getResizableNativeChart(state);
      if (selected?.run.kind !== "opaque") return null;
      const { width, height } = selected.run.opaque;
      return { width, height };
    },
    canPreviewResize: canResizeChartTo,
    applyResize: (state, width, height) =>
      resizeSelectedNativeChart(state, frame(width, height)),
    getMaxWidth,
  };
}
