import { For, type JSX } from "solid-js";
import { useI18n } from "@/i18n/I18nContext.js";
import type { TranslationKey } from "@/i18n/index.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";
import type { NativeChartPresetRef } from "@/core/nativeChartPresets.js";
import {
  NATIVE_CHART_PALETTES,
  NATIVE_CHART_QUICK_LAYOUTS,
  NATIVE_CHART_STYLE_PRESETS,
} from "@/core/nativeChartPresets.js";
import { SurfaceButton } from "@/ui/public/SurfaceButton.js";
import { Text } from "@/ui/public/Text.js";

export type ChartPresetGalleryKind = "palette" | "style" | "layout";

interface PresetEntry {
  id: string;
  labelKey: string;
  swatches?: readonly string[];
}

function entriesFor(kind: ChartPresetGalleryKind): readonly PresetEntry[] {
  if (kind === "palette") {
    return NATIVE_CHART_PALETTES.map((p) => ({
      id: p.id,
      labelKey: p.labelKey,
      swatches: p.colors.slice(0, 4),
    }));
  }
  if (kind === "style") return NATIVE_CHART_STYLE_PRESETS;
  return NATIVE_CHART_QUICK_LAYOUTS;
}

/**
 * Gallery of declarative chart design presets (OX-021 R). Each tile applies
 * one preset through the public `applyNativeChartPreset` command, which is a
 * single atomic history entry.
 */
export function ChartPresetGallery(props: {
  api: ToolbarActionApi;
  kind: ChartPresetGalleryKind;
}): JSX.Element {
  const t = useI18n();
  const canApply = (): boolean =>
    props.api.commands.canExecute("applyNativeChartPreset");
  const apply = (id: string): void => {
    if (!canApply()) return;
    const ref: NativeChartPresetRef = { type: props.kind, id };
    props.api.commands.execute("applyNativeChartPreset", ref);
    props.api.focusEditor();
  };
  return (
    <div
      class="oasis-editor-chart-type-gallery"
      data-testid={`editor-toolbar-chart-${props.kind}-gallery`}
    >
      <For each={entriesFor(props.kind)}>
        {(entry): JSX.Element => (
          <SurfaceButton
            class="oasis-editor-chart-type-gallery-tile"
            label={t(entry.labelKey as TranslationKey)}
            data-testid={`editor-toolbar-chart-${props.kind}-${entry.id}`}
            disabled={!canApply()}
            onClick={(): void => apply(entry.id)}
          >
            <Text size="sm">{t(entry.labelKey as TranslationKey)}</Text>
            {entry.swatches ? (
              <Text aria-hidden="true">
                <For each={entry.swatches}>
                  {(color): JSX.Element => (
                    <Text
                      style={{
                        display: "inline-block",
                        width: "10px",
                        height: "10px",
                        "margin-right": "2px",
                        background: color,
                      }}
                    />
                  )}
                </For>
              </Text>
            ) : null}
          </SurfaceButton>
        )}
      </For>
    </div>
  );
}
