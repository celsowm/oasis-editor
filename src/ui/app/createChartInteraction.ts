import { createNativeChartResizeAdapter } from "@/app/controllers/nativeChartResizeAdapter.js";
import { getResizableNativeChart } from "@/core/commands/nativeChartResize.js";
import { resolvePlacedInstance } from "@/layoutProjection/objectScene.js";
import { getSelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import { createSignal } from "solid-js";
import type { ChartElement } from "@/ooxml/word/nativeChartElements.js";
import { resolveChartStyle } from "@/ooxml/word/nativeChartPreviewStyle.js";
import {
  updateSelectedNativeChartProperties,
  type UpdateNativeChartPropertiesOptions,
} from "@/core/commands/nativeChartData.js";
import type { ChartInspectorState } from "@/ui/overlays/ChartFormatInspector.js";
import {
  chartElementsFor,
  resolveChartElementAt,
  stepChartElement,
} from "@/ui/app/chartElementSelection.js";

import {
  createDiagramResize,
  diagramElementStep,
  diagramBox,
  resolveDiagramBox,
  type DiagramBox,
  type DiagramInteractionDeps,
} from "./diagramInteraction.js";
import type { EditorState } from "@/core/model.js";

interface ChartInteractionDeps extends DiagramInteractionDeps {
  surfaceRef: () => HTMLElement | undefined;
  zoomFactor: () => number;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
  ) => void;
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createChartInteraction(deps: ChartInteractionDeps) {
  const { state, caretBox, applyTransactionalState, surfaceRef, zoomFactor } =
    deps;
  const selectedChartBox = (): DiagramBox | null => {
    // Track the same layout/caret lifecycle as the other overlay accessors.
    caretBox();
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "opaque" || deps.isReadOnly())
      return null;
    const snapshot = deps.getSnapshot();
    if (!snapshot) return null;
    const entry = resolvePlacedInstance(
      (snapshot.inlineCharts ?? []).filter(
        (o) =>
          o.paragraphId === selected.paragraph.id &&
          o.startOffset === selected.offset,
      ),
      { pageIndex: deps.caretHint()?.pageIndex },
    );
    return entry ? diagramBox(snapshot, entry, deps.dragPreviewStore) : null;
  };
  const selectedAuthoredChartBox = (): DiagramBox | null => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "nativeChart") return null;
    const snapshot = deps.getSnapshot();
    if (!snapshot) return null;
    const hint = deps.caretHint();
    const floating = Boolean(selected.run.nativeChart.floating);

    return resolveDiagramBox(
      snapshot,
      floating ? snapshot.floatingCharts : snapshot.inlineCharts,
      selected,
      hint,
      deps.dragPreviewStore,
    );
  };
  // OX-021 T: transient chart element selection (never serialized). The
  // first click selects the chart object; a later click on the already
  // selected chart selects the element under the pointer; Escape walks back.
  const [chartElementId, setChartElementId] = createSignal<string | null>(null);
  let chartWasSelectedAtPress = false;
  const authoredChartElements = (): {
    box: DiagramBox;
    elements: ChartElement[];
  } | null => {
    const selected = getResizableNativeChart(state);
    if (!selected || selected.run.kind !== "nativeChart") return null;
    const box = selectedAuthoredChartBox();
    if (!box) return null;
    const chart = selected.run.nativeChart;
    return {
      box,
      elements: chartElementsFor(
        chart.model,
        chart.width,
        chart.height,
        state.document.design?.themeData,
      ),
    };
  };
  const selectedChartElementBox = (): {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null => {
    const id = chartElementId();
    if (!id) return null;
    const resolved = authoredChartElements();
    const element = resolved?.elements.find((e) => e.id === id);
    if (!resolved || !element) return null;
    return {
      left: resolved.box.left + element.bounds.x,
      top: resolved.box.top + element.bounds.y,
      width: element.bounds.width,
      height: element.bounds.height,
    };
  };
  const chartInspector = (): ChartInspectorState | null => {
    const id = chartElementId();
    const resolved = id ? authoredChartElements() : null;
    const element = resolved?.elements.find((e) => e.id === id);
    const selected = getResizableNativeChart(state);
    if (!resolved || !element || selected?.run.kind !== "nativeChart") {
      return null;
    }
    const model = selected.run.nativeChart.model;
    const series =
      element.series === undefined
        ? undefined
        : model.series.find((s) => s.index === element.series);
    const position = series ? model.series.indexOf(series) : -1;
    const style = resolveChartStyle(state.document.design?.themeData, model);
    return {
      left: resolved.box.left + resolved.box.width + 12,
      // Clear of the floating layout-options button at the chart corner.
      top: resolved.box.top + 40,
      role: element.role,
      ...(series ? { series: series.index } : {}),
      ...(series?.name ? { seriesName: series.name } : {}),
      ...(position >= 0 ? { seriesColor: style.seriesColors[position] } : {}),
      model,
    };
  };
  const updateChartProperties = (
    options: UpdateNativeChartPropertiesOptions,
  ): void => {
    applyTransactionalState((current) =>
      updateSelectedNativeChartProperties(current, options),
    );
  };
  const capturePress = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    chartWasSelectedAtPress = Boolean(selectedAuthoredChartBox());
  };

  const handleKey = (event: KeyboardEvent): boolean => {
    if (event.key === "Escape" && chartElementId()) {
      setChartElementId(null);
      return true;
    }
    const current = chartElementId();
    const step = diagramElementStep(event, Boolean(current));
    if (!step) return false;
    const resolved = authoredChartElements();
    if (!resolved) return false;
    const next = stepChartElement(resolved.elements, current, step);
    if (!next) return false;
    setChartElementId(next.id);
    return true;
  };
  const updateChartElementSelection = (event: PointerEvent): void => {
    const resolved = chartWasSelectedAtPress ? authoredChartElements() : null;
    const surface = surfaceRef();
    if (!resolved || !surface) {
      setChartElementId(null);
      return;
    }
    const rect = surface.getBoundingClientRect();
    const zoom = zoomFactor() > 0 ? zoomFactor() : 1;
    const localX = (event.clientX - rect.left) / zoom - resolved.box.left;
    const localY = (event.clientY - rect.top) / zoom - resolved.box.top;
    const hit = resolveChartElementAt(resolved.elements, localX, localY);
    setChartElementId(hit ? hit.id : null);
  };
  const selectedFloatingChartBox = (): Pick<
    DiagramBox,
    "left" | "top" | "width" | "height"
  > | null => {
    caretBox();
    if (deps.isReadOnly() || (state.activeZone ?? "main") !== "main")
      return null;
    const selected = getSelectedObjectRun(
      state,
      (run) =>
        run.kind === "opaque" &&
        run.opaque.objectKind === "chart" &&
        run.opaque.placement === "anchor",
    );
    if (!selected) return null;
    const snapshot = deps.getSnapshot();
    if (!snapshot) return null;
    const entry = resolvePlacedInstance(
      (snapshot.floatingCharts ?? []).filter(
        (object) =>
          object.paragraphId === selected.paragraph.id &&
          object.startOffset === selected.offset,
      ),
      { pageIndex: deps.caretHint()?.pageIndex },
    );
    if (!entry) return null;
    const preview = deps.dragPreviewStore?.for(
      entry.paragraphId,
      entry.startOffset,
    );
    return {
      left: entry.bounds.left - snapshot.surfaceRect.left + (preview?.dx ?? 0),
      top: entry.bounds.top - snapshot.surfaceRect.top + (preview?.dy ?? 0),
      width: entry.bounds.width,
      height: entry.bounds.height,
    };
  };

  const resize = createDiagramResize(
    deps,
    createNativeChartResizeAdapter,
    () => selectedChartBox() ?? selectedAuthoredChartBox(),
  );
  return {
    selectedChartBox,
    selectedAuthoredChartBox,
    selectedChartElementBox,
    chartInspector,
    updateChartProperties,
    selectedFloatingChartBox,
    startChartResize: resize.start,
    stopResize: resize.stop,
    capturePress,
    handleKey,
    updateChartElementSelection,
  };
}
