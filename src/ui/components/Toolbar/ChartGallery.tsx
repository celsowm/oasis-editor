import { For, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { TranslationKey } from "@/i18n/index.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { Text } from "@/ui/public/Text.js";

interface ChartTile {
  kind: string;
  icon: string;
  labelKey: TranslationKey;
}

const CHART_TILES: readonly ChartTile[] = [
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
 * Chart insertion gallery for OX-021 slice F. Each tile dispatches
 * `insertNativeChart` with a supported literal-cache chart family.
 */
export function ChartGallery(props: { api: ToolbarActionApi }): JSX.Element {
  const t = useI18n();
  const canInsert = (): boolean =>
    props.api.commands.canExecute("insertNativeChart");
  const insert = (kind: string): void => {
    if (!canInsert()) return;
    props.api.commands.execute("insertNativeChart", kind);
    props.api.focusEditor();
  };

  return (
    <div class="oasis-editor-chart-gallery">
      <For each={CHART_TILES}>
        {(tile): JSX.Element => (
          <SurfaceButton
            class="oasis-editor-chart-gallery-tile"
            icon={tile.icon}
            label={t(tile.labelKey)}
            data-testid={`editor-toolbar-chart-${tile.kind}`}
            disabled={!canInsert()}
            onClick={(): void => insert(tile.kind)}
          >
            <Text size="sm">{t(tile.labelKey)}</Text>
          </SurfaceButton>
        )}
      </For>
    </div>
  );
}
