import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { ChartTypeGallery } from "@/ui/components/Toolbar/ChartTypeGallery.js";
import { ChartPresetGallery } from "@/ui/components/Toolbar/ChartPresetGallery.js";

export function appendChartItems(items: ToolbarItem[]): void {
  // --- Chart Design (contextual tab): Type group ---
  items.push({
    type: "menu",
    id: "editor-toolbar-chart-type",
    testId: "editor-toolbar-chart-type",
    tab: "chartDesign",
    group: "chartType",
    row: 1,
    ribbonSize: "large",
    iconName: "chart-column",
    labelKey: "chart.type",
    tooltipKey: "chart.type",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    panelClass: "oasis-editor-chart-type-panel",
    content: { kind: "custom", render: (api) => ChartTypeGallery({ api }) },
  });

  // --- Chart Design (contextual tab): Data group (OX-021 S) ---
  items.push({
    type: "button",
    id: "editor-toolbar-chart-edit-data",
    testId: "editor-toolbar-chart-edit-data",
    tab: "chartDesign",
    group: "chartData",
    row: 1,
    ribbonSize: "large",
    iconName: "table",
    labelKey: "chart.editData",
    tooltipKey: "chart.editData",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    command: "openNativeChartData",
  });

  // --- Chart Design (contextual tab): Styles group (OX-021 R) ---
  for (const [id, kind, icon, key, row] of [
    [
      "editor-toolbar-chart-quick-layout",
      "layout",
      "layout",
      "chart.quickLayout",
      1,
    ],
    [
      "editor-toolbar-chart-colors",
      "palette",
      "chart-column",
      "chart.changeColors",
      1,
    ],
    ["editor-toolbar-chart-styles", "style", "grid", "chart.styles", 1],
  ] as const) {
    items.push({
      type: "menu",
      id,
      testId: id,
      tab: "chartDesign",
      group: "chartStyles",
      row,
      ribbonSize: "large",
      iconName: icon,
      labelKey: key,
      tooltipKey: key,
      isVisible: (api) => api.commands.state("chartContext").isEnabled,
      panelClass: "oasis-editor-chart-type-panel",
      content: {
        kind: "custom",
        render: (api) => ChartPresetGallery({ api, kind }),
      },
    });
  }

  // --- Chart Design (contextual tab): Title group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-title",
    testId: "editor-toolbar-chart-title",
    tab: "chartDesign",
    group: "chartTitle",
    row: 1,
    iconName: "text",
    labelKey: "chart.title",
    tooltipKey: "chart.title",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartTitle").isActive,
    command: "toggleChartTitle",
  });

  // --- Chart Design (contextual tab): Legend group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-legend",
    testId: "editor-toolbar-chart-legend",
    tab: "chartDesign",
    group: "chartLegend",
    row: 1,
    iconName: "layout",
    labelKey: "chart.legend",
    tooltipKey: "chart.legend",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartLegend").isActive,
    command: "toggleChartLegend",
  });

  // --- Chart Design (contextual tab): Axes group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-axis-category",
    testId: "editor-toolbar-chart-axis-category",
    tab: "chartDesign",
    group: "chartAxes",
    row: 2,
    iconName: "grid",
    labelKey: "chart.axisCategory",
    tooltipKey: "chart.axisCategory",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartCategoryAxis").isActive,
    command: "toggleChartCategoryAxis",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-axis-value",
    testId: "editor-toolbar-chart-axis-value",
    tab: "chartDesign",
    group: "chartAxes",
    row: 2,
    iconName: "type",
    labelKey: "chart.axisValue",
    tooltipKey: "chart.axisValue",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartValueAxis").isActive,
    command: "toggleChartValueAxis",
  });

  // --- Chart Design (contextual tab): Data Labels group ---
  items.push({
    type: "toggle",
    id: "editor-toolbar-chart-data-labels",
    testId: "editor-toolbar-chart-data-labels",
    tab: "chartDesign",
    group: "chartDataLabels",
    row: 2,
    iconName: "list",
    labelKey: "chart.dataLabels",
    tooltipKey: "chart.dataLabels",
    isVisible: (api) => api.commands.state("chartContext").isEnabled,
    isActive: (api) => api.commands.state("toggleChartDataLabels").isActive,
    command: "toggleChartDataLabels",
  });
}
