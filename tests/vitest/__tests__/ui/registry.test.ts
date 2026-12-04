import { describe, expect, it } from "vitest";
import { createToolbarRegistry } from "@/ui/components/Toolbar/registry/ToolbarRegistry.js";
import { MenuRegistry } from "@/ui/components/Menubar/menuRegistry.js";
import { useEditorRuntimePlugins } from "@/ui/app/useEditorRuntimePlugins.js";
import { createDefaultToolbarPreset } from "@/ui/components/Toolbar/presets/defaultToolbar.js";
import { OASIS_TOOLBAR_ITEMS } from "@/ui/components/Toolbar/presets/builtinToolbarIds.js";
import { RIBBON_TABS } from "@/ui/components/Toolbar/schema/items.js";
import {
  buildRibbonGroups,
  resolveResponsiveRibbonGroups,
} from "@/ui/components/Toolbar/ribbon/ribbonModel.js";
import { createTranslator } from "@/i18n/index.js";

const t = createTranslator(() => "pt-BR");

describe("UI registries", () => {
  it("exposes the visual Design gallery and background editors", () => {
    const items = createDefaultToolbarPreset(t);
    const design = items.filter((item) => item.tab === "design");
    expect(design.map((item) => item.id)).toEqual([
      "editor-toolbar-design-themes",
      "editor-toolbar-design-default",
      "editor-toolbar-design-watermark",
      "editor-toolbar-design-page-color",
      "editor-toolbar-design-page-borders",
    ]);
    const themes = design.find(
      (item) => item.id === "editor-toolbar-design-themes",
    );
    expect(themes?.type).toBe("menu");
    expect(themes && themes.type === "menu" && themes.content.kind).toBe(
      "custom",
    );
  });

  it("keeps every default and contextual preset group label user-facing", () => {
    for (const locale of ["en", "pt-BR"] as const) {
      const translate = createTranslator(() => locale);
      const items = createDefaultToolbarPreset(translate);

      for (const tab of RIBBON_TABS) {
        for (const group of buildRibbonGroups(items, tab, translate)) {
          expect(group.label, `${locale}/${tab}/${group.id}`).not.toBe("");
          expect(group.label, `${locale}/${tab}/${group.id}`).not.toBe(
            group.id,
          );
          expect(group.label, `${locale}/${tab}/${group.id}`).not.toMatch(
            /^[a-z]+(?:[A-Z][a-z]+)+$/,
          );
        }
      }
    }
  });

  it("deduplicates and orders toolbar items", () => {
    const registry = createToolbarRegistry();

    registry.register({ id: "b", type: "button", command: "b", order: 20 });
    registry.register({ id: "a", type: "button", command: "a", order: 10 });
    registry.register({
      id: "a",
      type: "button",
      command: "a2",
      order: 5,
      tooltip: "updated",
    });

    expect(registry.getItems().map((item) => item.id)).toEqual(["a", "b"]);
    expect((registry.getItems()[0] as { tooltip?: string })?.tooltip).toBe(
      "updated",
    );

    registry.remove("a");
    expect(registry.getItems().map((item) => item.id)).toEqual(["b"]);
  });

  it("supports positional insertion, replacement, moving and removal", () => {
    const registry = createToolbarRegistry();
    registry.register({ id: "bold", type: "toggle", command: "bold" });
    registry.register({ id: "italic", type: "toggle", command: "italic" });

    registry.insertAfter("bold", {
      id: "brand",
      type: "button",
      command: "brand",
    });
    expect(registry.getOrdered().map((item) => item.id)).toEqual([
      "bold",
      "brand",
      "italic",
    ]);

    registry.replace("brand", {
      id: "brand",
      type: "button",
      command: "brand2",
    });
    expect((registry.get("brand") as { command?: string }).command).toBe(
      "brand2",
    );

    registry.move("brand", 0);
    expect(registry.getOrdered().map((item) => item.id)).toEqual([
      "brand",
      "bold",
      "italic",
    ]);

    registry.move("brand", { after: "italic" });
    expect(registry.getOrdered().map((item) => item.id)).toEqual([
      "bold",
      "italic",
      "brand",
    ]);

    registry.move("brand", { before: "bold" });
    expect(registry.getOrdered().map((item) => item.id)).toEqual([
      "brand",
      "bold",
      "italic",
    ]);
  });

  it("preserves ribbon placement metadata through toolbar registry operations", () => {
    const registry = createToolbarRegistry();
    registry.register({
      id: "font",
      type: "button",
      command: "font",
      tab: "home",
      group: "font",
      row: 1,
      ribbonSize: "large",
    });
    registry.insertAfter("font", {
      id: "ai",
      type: "button",
      command: "ai",
      tab: "ai",
      group: "assistant",
      row: 2,
    });

    expect(registry.get("ai")).toMatchObject({
      tab: "ai",
      group: "assistant",
      row: 2,
    });
    expect(registry.get("font")).toMatchObject({ ribbonSize: "large" });

    registry.replace("font", {
      id: "font",
      type: "button",
      command: "font2",
      tab: "home",
      group: "text",
      row: 2,
      ribbonSize: "large",
    });
    registry.move("ai", { before: "font" });

    expect(registry.getOrdered().map((item) => item.id)).toEqual([
      "ai",
      "font",
    ]);
    expect(registry.get("font")).toMatchObject({
      tab: "home",
      group: "text",
      row: 2,
      ribbonSize: "large",
    });
  });

  it("assigns every default toolbar item to a known ribbon tab, group and row", () => {
    const knownTabs = new Set<string>(RIBBON_TABS);
    const items = createDefaultToolbarPreset(t);

    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(knownTabs.has(item.tab ?? "")).toBe(true);
      expect(item.group).toBeTruthy();
      expect([1, 2, 3]).toContain(item.row);
    }

    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.fontFamily),
    ).toMatchObject({ tab: "home", group: "font", row: 1 });
    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.insertTable),
    ).toMatchObject({ tab: "insert", group: "tables", row: 1 });
    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.symbols),
    ).toMatchObject({
      type: "custom",
      tab: "insert",
      group: "symbols",
      ribbonSize: "large",
    });
    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.specialIndent),
    ).toMatchObject({ tab: "home", group: "paragraph", row: 1 });
    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.margins),
    ).toMatchObject({ tab: "layout", group: "section", ribbonSize: "large" });
    expect(
      items.find((item) => item.id === OASIS_TOOLBAR_ITEMS.section),
    ).toMatchObject({ tab: "layout", group: "section", ribbonSize: "large" });

    const fileItems = items.filter(
      (item) => item.tab === "file" && item.group === "document",
    );
    expect(fileItems.map((item) => item.id)).toEqual([
      OASIS_TOOLBAR_ITEMS.saveDocument,
      OASIS_TOOLBAR_ITEMS.newDocument,
      OASIS_TOOLBAR_ITEMS.importDocument,
      OASIS_TOOLBAR_ITEMS.exportDocx,
      OASIS_TOOLBAR_ITEMS.exportPdf,
      OASIS_TOOLBAR_ITEMS.print,
    ]);
    expect(
      fileItems.map((item) => ("labelKey" in item ? item.labelKey : undefined)),
    ).toEqual([
      "generic.save",
      "toolbar.newDocument",
      "toolbar.importDocx",
      "toolbar.exportDocx",
      "toolbar.exportPdf",
      "toolbar.print",
    ]);
    expect(
      fileItems.every(
        (item) => "ribbonSize" in item && item.ribbonSize === "large",
      ),
    ).toBe(true);
  });

  it("keeps table mutation actions in a compact, directly accessible stack", () => {
    const items = createDefaultToolbarPreset(t);
    const byId = (id: string): (typeof items)[number] | undefined =>
      items.find((item) => item.id === id);

    for (const id of [
      "editor-toolbar-tbl-insert-row-above",
      "editor-toolbar-tbl-insert-row-below",
      "editor-toolbar-tbl-insert-col-left",
      "editor-toolbar-tbl-insert-col-right",
    ]) {
      expect(byId(id)).toBeDefined();
      expect(byId(id)).not.toMatchObject({ ribbonSize: "large" });
    }
    for (const id of [
      "editor-toolbar-tbl-delete-row",
      "editor-toolbar-tbl-delete-col",
      "editor-toolbar-tbl-merge",
      "editor-toolbar-tbl-split",
      "editor-toolbar-tbl-autofit",
    ]) {
      expect(byId(id)).not.toMatchObject({ ribbonSize: "large" });
    }
    expect(byId("editor-toolbar-tbl-style-options")).toMatchObject({
      ribbonSize: "large",
    });
    expect(byId("editor-toolbar-tbl-shading")).toMatchObject({
      ribbonSize: "large",
    });
    expect(byId("editor-toolbar-tbl-insert-row-above")).toMatchObject({
      labelKey: "table.insertAbove",
      tooltipKey: "table.insertRowAbove",
    });
  });

  it("allows compact sizing only for contextual groups with a compact presentation", () => {
    const items = createDefaultToolbarPreset(t);
    const compactGroups = new Set(["rowsColumns", "merge", "sort", "cellSize", "alignment"]);

    for (const tab of ["tableDesign", "tableLayout"] as const) {
      const groups = buildRibbonGroups(items, tab, t);
      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) {
        const compact = tab === "tableLayout" && compactGroups.has(group.id);
        expect(group.resizePolicy.states).toEqual(
          compact ? ["full", "compact", "collapsed"] : ["full", "collapsed"],
        );
        if (compact) expect(group.resizePolicy.compactLabels).toBe("hide");
      }
    }
  });

  it("separates large ribbon items from normal two-row items", () => {
    const groups = buildRibbonGroups(
      [
        {
          id: "large-a",
          type: "button",
          command: "largeA",
          tab: "layout",
          group: "section",
          row: 1,
          ribbonSize: "large",
        },
        {
          id: "row-one",
          type: "button",
          command: "rowOne",
          tab: "layout",
          group: "section",
          row: 1,
        },
        {
          id: "large-b",
          type: "menu",
          tab: "layout",
          group: "section",
          row: 2,
          ribbonSize: "large",
          content: { kind: "items", items: [] },
        },
        {
          id: "row-two",
          type: "button",
          command: "rowTwo",
          tab: "layout",
          group: "section",
          row: 2,
        },
      ],
      "layout",
      t,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]!.largeItems.map((item) => item.id)).toEqual([
      "large-a",
      "large-b",
    ]);
    expect(groups[0]!.rows[1].map((item) => item.id)).toEqual(["row-one"]);
    expect(groups[0]!.rows[2].map((item) => item.id)).toEqual(["row-two"]);
  });

  it("marks the Clipboard group compact declaratively without losing its stack", () => {
    const items = createDefaultToolbarPreset(t);
    const groups = buildRibbonGroups(items, "home", t);

    const clipboard = groups.find((group) => group.id === "clipboard");
    expect(clipboard?.layout).toBe("compact");
    expect(clipboard?.rows[3].map((item) => item.id)).toEqual([
      "editor-toolbar-format-painter",
    ]);

    // Two-row groups keep their established arrangement.
    expect(groups.find((group) => group.id === "font")?.layout).toBe(
      "two-rows",
    );
  });

  it("honours an explicit compact layout over the row-three default", () => {
    const groups = buildRibbonGroups(
      [
        {
          id: "stack-first",
          type: "button",
          command: "stackFirst",
          tab: "home",
          group: "clipboard",
          row: 1,
          ribbonGroupLayout: "compact",
        },
        {
          id: "stack-third",
          type: "button",
          command: "stackThird",
          tab: "home",
          group: "clipboard",
          row: 3,
        },
      ],
      "home",
      t,
    );

    expect(groups[0]?.layout).toBe("compact");
    expect(groups[0]?.rows[3].map((item) => item.id)).toEqual(["stack-third"]);
  });

  it("resolves ribbon groups from full to compact to collapsed by priority", () => {
    const groups = buildRibbonGroups(
      [
        {
          id: "styles",
          type: "button",
          command: "styles",
          tab: "home",
          group: "styles",
          row: 1,
          ribbonGroupResize: {
            states: ["full", "compact", "collapsed"],
            priority: 10,
            compactMinWidth: 120,
            collapsedMinWidth: 64,
          },
        },
        {
          id: "font",
          type: "button",
          command: "font",
          tab: "home",
          group: "font",
          row: 1,
          ribbonGroupResize: {
            states: ["full", "compact", "collapsed"],
            priority: 40,
            compactMinWidth: 160,
            collapsedMinWidth: 64,
          },
        },
      ],
      "home",
      t,
    );

    const wide = resolveResponsiveRibbonGroups(groups, 500, {
      styles: { full: 220, compact: 120, collapsed: 64 },
      font: { full: 240, compact: 160, collapsed: 64 },
    });
    expect(wide.map((group) => [group.id, group.resizeState])).toEqual([
      ["font", "full"],
      ["styles", "full"],
    ]);

    const medium = resolveResponsiveRibbonGroups(groups, 372, {
      styles: { full: 220, compact: 120, collapsed: 64 },
      font: { full: 240, compact: 160, collapsed: 64 },
    });
    expect(medium.map((group) => [group.id, group.resizeState])).toEqual([
      ["font", "full"],
      ["styles", "compact"],
    ]);

    const narrow = resolveResponsiveRibbonGroups(groups, 240, {
      styles: { full: 220, compact: 120, collapsed: 64 },
      font: { full: 240, compact: 160, collapsed: 64 },
    });
    expect(narrow.map((group) => [group.id, group.resizeState])).toEqual([
      ["font", "compact"],
      ["styles", "collapsed"],
    ]);
  });

  it("honors explicit priorities before right-to-left order within each resize round", () => {
    const groups = buildRibbonGroups(
      [
        {
          id: "font",
          type: "button",
          command: "font",
          tab: "home",
          group: "font",
          row: 1,
          ribbonGroupResize: {
            states: ["full", "compact", "collapsed"],
            priority: 1,
            compactMinWidth: 70,
            collapsedMinWidth: 50,
          },
        },
        {
          id: "paragraph",
          type: "button",
          command: "paragraph",
          tab: "home",
          group: "paragraph",
          row: 1,
          ribbonGroupResize: {
            states: ["full", "compact", "collapsed"],
            priority: 99,
            compactMinWidth: 70,
            collapsedMinWidth: 50,
          },
        },
      ],
      "home",
      t,
    );

    const resolved = resolveResponsiveRibbonGroups(groups, 170, {
      font: { full: 100, compact: 70, collapsed: 50 },
      paragraph: { full: 100, compact: 70, collapsed: 50 },
    });

    expect(resolved.map((group) => [group.id, group.resizeState])).toEqual([
      ["font", "compact"],
      ["paragraph", "full"],
    ]);
  });

  it("deduplicates and unregisters menu items", () => {
    const registry = new MenuRegistry();

    registry.register({ id: "file", path: "File", order: 10 });
    registry.register({ id: "edit", path: "Edit", order: 5 });
    registry.register({
      id: "edit",
      path: "Edit",
      order: 1,
      shortcut: "Ctrl+E",
    });

    expect(registry.getItems().map((item) => item.id)).toEqual([
      "edit",
      "file",
    ]);
    expect(registry.getItems()[0]?.shortcut).toBe("Ctrl+E");

    registry.unregister("edit");
    expect(registry.getItems().map((item) => item.id)).toEqual(["file"]);
  });

  it("keeps menubar customizations local to a runtime plugin registry", () => {
    const first = useEditorRuntimePlugins({
      essentialsPlugin: { name: "Essentials" },
      t,
      customizeMenubar(registry) {
        registry.register({
          id: "client_custom",
          path: "Tools/Client Custom",
          command: "clientCustom",
        });
      },
    });
    const second = useEditorRuntimePlugins({
      essentialsPlugin: { name: "Essentials" },
      t,
    });

    expect(
      first.menuRegistry.getItems().some((item) => item.id === "client_custom"),
    ).toBe(true);
    expect(
      second.menuRegistry
        .getItems()
        .some((item) => item.id === "client_custom"),
    ).toBe(false);
  });

  it("places plugin toolbar items without explicit placement in Plugins General", () => {
    const runtime = useEditorRuntimePlugins({
      essentialsPlugin: { name: "Essentials" },
      t,
      externalPlugins: [
        {
          name: "Plugin",
          toolbar: [{ id: "plugin_action", command: "pluginAction" }],
        },
      ],
    });

    expect(runtime.toolbarRegistry.get("plugin_action")).toMatchObject({
      tab: "plugins",
      group: "general",
      row: 1,
    });
  });

  it("preserves plugin-contributed large ribbon items", () => {
    const runtime = useEditorRuntimePlugins({
      essentialsPlugin: { name: "Essentials" },
      t,
      externalPlugins: [
        {
          name: "Plugin",
          toolbar: [
            {
              id: "plugin_large_action",
              command: "pluginLargeAction",
              ribbonSize: "large",
            },
          ],
        },
      ],
    });

    expect(runtime.toolbarRegistry.get("plugin_large_action")).toMatchObject({
      tab: "plugins",
      group: "general",
      row: 1,
      ribbonSize: "large",
    });
  });

  it("preserves plugin-contributed ribbon resize metadata", () => {
    const runtime = useEditorRuntimePlugins({
      essentialsPlugin: { name: "Essentials" },
      t,
      externalPlugins: [
        {
          name: "Plugin",
          toolbar: [
            {
              id: "plugin_responsive_action",
              command: "pluginResponsiveAction",
              group: "analysis",
              ribbonGroupResize: {
                priority: 15,
                compactMinWidth: 112,
                collapsedMinWidth: 72,
                collapsedIcon: "sparkles",
                compactLabels: "hide",
              },
            },
          ],
        },
      ],
    });

    expect(
      runtime.toolbarRegistry.get("plugin_responsive_action"),
    ).toMatchObject({
      tab: "plugins",
      group: "analysis",
      ribbonGroupResize: {
        priority: 15,
        compactMinWidth: 112,
        collapsedMinWidth: 72,
        collapsedIcon: "sparkles",
        compactLabels: "hide",
      },
    });

    const groups = buildRibbonGroups(
      runtime.toolbarRegistry.getOrdered(),
      "plugins",
      t,
    );
    expect(groups.find((group) => group.id === "analysis")).toMatchObject({
      resizePolicy: {
        priority: 15,
        compactMinWidth: 112,
        collapsedMinWidth: 72,
        collapsedIcon: "sparkles",
        compactLabels: "hide",
      },
    });
  });
});
