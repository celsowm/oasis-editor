import { For, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { TranslationKey } from "@/i18n/index.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { Text } from "@/ui/public/Text.js";

interface ChartTypeTile {
  kind: string;
  icon: string;
  labelKey: TranslationKey;
}

const CHART_TYPE_TILES: readonly ChartTypeTile[] = [
  {
    kind: "barChart",
    icon: "chart-column",
    labelKey: "toolbar.chart.barChart",
  },
  {
    kind: "lineChart",
    icon: "chart-line",
    labelKey: "toolbar.chart.lineChart",
  },
  {
    kind: "areaChart",
    icon: "chart-area",
    labelKey: "toolbar.chart.areaChart",
  },
  {
    kind: "pieChart",
    icon: "chart-pie",
    labelKey: "toolbar.chart.pieChart",
  },
  {
    kind: "doughnutChart",
    icon: "donut",
    labelKey: "toolbar.chart.doughnutChart",
  },
  {
    kind: "scatterChart",
    icon: "chart-scatter",
    labelKey: "toolbar.chart.scatterChart",
  },
];

/**
 * Chart type gallery for OX-021 slice I. Each tile dispatches
 * `updateNativeChartProperties` with a new chart kind, preserving series data.
 */
export function ChartTypeGallery(props: {
  api: ToolbarActionApi;
}): JSX.Element {
  const t = useI18n();
  const canChange = (): boolean =>
    props.api.commands.canExecute("updateNativeChartProperties");
  const changeType = (kind: string): void => {
    if (!canChange()) return;
    props.api.commands.execute("updateNativeChartProperties", { kind });
    props.api.focusEditor();
  };

  return (
    <div class="oasis-editor-chart-type-gallery">
      <For each={CHART_TYPE_TILES}>
        {(tile): JSX.Element => (
          <SurfaceButton
            class="oasis-editor-chart-type-gallery-tile"
            icon={tile.icon}
            label={t(tile.labelKey)}
            data-testid={`editor-toolbar-chart-type-${tile.kind}`}
            disabled={!canChange()}
            onClick={(): void => changeType(tile.kind)}
          >
            <Text size="sm">{t(tile.labelKey)}</Text>
          </SurfaceButton>
        )}
      </For>
    </div>
  );
}
