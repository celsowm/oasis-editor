import { Show, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { UpdateNativeChartPropertiesOptions } from "@/core/commands/nativeChartData.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import type { ChartElementRole } from "@/ooxml/word/nativeChartElements.js";
import { Button } from "@/ui/public/Button.js";
import { ColorField } from "@/ui/public/ColorField.js";
import { NumberField } from "@/ui/public/NumberField.js";
import { TextField } from "@/ui/public/TextField.js";

export interface ChartInspectorState {
  left: number;
  top: number;
  role: ChartElementRole;
  /** Series index (`c:idx`) for series-bound elements. */
  series?: number;
  seriesName?: string;
  /** Resolved colour currently painted for the selected series. */
  seriesColor?: string;
  model: NativeChartModel;
}

const SERIES_ROLES: ReadonlySet<ChartElementRole> = new Set([
  "series",
  "dataPoint",
  "dataLabel",
  "legendEntry",
]);

/**
 * Contextual formatting inspector (OX-021 U). It only exposes controls the
 * model, layout and serializers already support for the selected element, and
 * commits each change as one typed property command (one history entry).
 */
export function ChartFormatInspector(props: {
  state: () => ChartInspectorState | null;
  onUpdate: (options: UpdateNativeChartPropertiesOptions) => void;
}): JSX.Element {
  const t = useI18n();
  return (
    <Show when={props.state()}>
      {(state) => {
        const scale = (): NonNullable<NativeChartModel["valueAxisScale"]> =>
          state().model.valueAxisScale ?? {};
        const setScale = (key: "min" | "max", value: number | null): void => {
          const next = { ...scale() };
          if (value === null) delete next[key];
          else next[key] = value;
          props.onUpdate({
            valueAxisScale: Object.keys(next).length ? next : null,
          });
        };
        return (
          <div
            class="oasis-editor-chart-inspector"
            data-testid="editor-chart-inspector"
            role="group"
            aria-label={t("chart.inspector.title")}
            style={{
              position: "absolute",
              left: `${state().left}px`,
              top: `${state().top}px`,
              width: "220px",
              padding: "10px",
              background: "#fff",
              border: "1px solid #d0d7de",
              "border-radius": "6px",
              "box-shadow": "0 4px 12px rgba(0,0,0,0.15)",
              "z-index": "6",
              display: "flex",
              "flex-direction": "column",
              gap: "8px",
            }}
            onPointerDown={(event): void => event.stopPropagation()}
          >
            <strong>
              {t(`chart.inspector.role.${state().role}` as never)}
            </strong>
            <Show
              when={
                SERIES_ROLES.has(state().role) && state().series !== undefined
              }
            >
              <ColorField
                label={`${t("chart.inspector.seriesColor")}${
                  state().seriesName ? ` — ${state().seriesName}` : ""
                }`}
                value={state().seriesColor ?? "#4472c4"}
                data-testid="editor-chart-inspector-series-color"
                onChange={(color): void =>
                  props.onUpdate({
                    seriesColor: { series: state().series!, color },
                  })
                }
              />
              <Button
                variant="secondary"
                size="sm"
                data-testid="editor-chart-inspector-series-color-reset"
                onClick={(): void =>
                  props.onUpdate({
                    seriesColor: { series: state().series!, color: null },
                  })
                }
              >
                {t("chart.inspector.resetColor")}
              </Button>
            </Show>
            <Show when={state().role === "title"}>
              <TextField
                label={t("chart.inspector.titleText")}
                value={state().model.title ?? ""}
                data-testid="editor-chart-inspector-title"
                onChange={(value): void =>
                  props.onUpdate({ title: value.trim() ? value : null })
                }
              />
            </Show>
            <Show when={state().role === "valueAxis"}>
              <NumberField
                label={t("chart.inspector.axisMin")}
                value={scale().min ?? ""}
                data-testid="editor-chart-inspector-axis-min"
                onChange={(value): void => setScale("min", value)}
              />
              <NumberField
                label={t("chart.inspector.axisMax")}
                value={scale().max ?? ""}
                data-testid="editor-chart-inspector-axis-max"
                onChange={(value): void => setScale("max", value)}
              />
            </Show>
            <Show when={state().role === "legendEntry"}>
              <div style={{ display: "flex", gap: "4px", "flex-wrap": "wrap" }}>
                {(["t", "b", "l", "r"] as const).map((position) => (
                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid={`editor-chart-inspector-legend-${position}`}
                    onClick={(): void =>
                      props.onUpdate({ legendPosition: position })
                    }
                  >
                    {t(`chart.inspector.legend.${position}` as never)}
                  </Button>
                ))}
              </div>
            </Show>
            <Show when={state().role === "gridline"}>
              <Button
                variant="secondary"
                size="sm"
                data-testid="editor-chart-inspector-hide-gridlines"
                onClick={(): void =>
                  props.onUpdate({
                    style: {
                      ...(state().model.style ?? {}),
                      gridlines: { visible: false },
                    },
                  })
                }
              >
                {t("chart.inspector.hideGridlines")}
              </Button>
            </Show>
          </div>
        );
      }}
    </Show>
  );
}
