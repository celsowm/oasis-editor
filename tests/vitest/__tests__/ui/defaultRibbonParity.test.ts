import { describe, expect, it } from "vitest";
import { OASIS_BUILTIN_COMMANDS } from "@/core/commands/builtinCommands.js";
import type { TranslateFn } from "@/i18n/index.js";
import { createDefaultToolbarPreset } from "@/ui/components/Toolbar/presets/defaultToolbar.js";
import { fontFamilyOptions } from "@/ui/components/Toolbar/presets/defaultToolbar/optionBuilders.js";
import {
  buildRibbonGroups,
  buildRibbonTabDefinitions,
  resolveResponsiveRibbonGroups,
} from "@/ui/components/Toolbar/ribbon/ribbonModel.js";
import type { ToolbarActionApi } from "@/ui/components/Toolbar/schema/items.js";

const t: TranslateFn = (key) => key;
const items = createDefaultToolbarPreset(t);

const exposed = [
  ["editor-toolbar-copy", "copy", "home", "clipboard"],
  ["editor-toolbar-cut", "cut", "home", "clipboard"],
  ["editor-toolbar-format-painter", "formatPainter", "home", "clipboard"],
  ["editor-toolbar-find", "find", "home", "editing"],
  ["editor-toolbar-select-all", "selectAll", "home", "editing"],
  ["editor-toolbar-page-break", "pageBreak", "insert", "pages"],
  [
    "editor-toolbar-insert-toc",
    "insertTableOfContents",
    "references",
    "tableOfContents",
  ],
  [
    "editor-toolbar-update-toc",
    "updateTableOfContents",
    "references",
    "tableOfContents",
  ],
  ["editor-toolbar-track-changes", "toggleTrackChanges", "review", "tracking"],
  ["editor-toolbar-spelling-marks", "toggleSpellingMarks", "review", "proofing"],
  ["editor-toolbar-grammar-marks", "toggleGrammarMarks", "review", "proofing"],
  ["editor-toolbar-accept-revisions", "acceptRevisions", "review", "changes"],
  ["editor-toolbar-reject-revisions", "rejectRevisions", "review", "changes"],
  ["editor-toolbar-previous-revision", "previousRevision", "review", "changes"],
  ["editor-toolbar-next-revision", "nextRevision", "review", "changes"],
  [
    "editor-toolbar-comments-panel",
    "toggleCommentsPanel",
    "review",
    "comments",
  ],
  ["editor-toolbar-new-comment", "newComment", "review", "comments"],
  ["editor-toolbar-reply-comment", "replyComment", "review", "comments"],
  ["editor-toolbar-edit-comment", "editComment", "review", "comments"],
  ["editor-toolbar-previous-comment", "previousComment", "review", "comments"],
  ["editor-toolbar-next-comment", "nextComment", "review", "comments"],
  ["editor-toolbar-resolve-comment", "resolveComment", "review", "comments"],
  ["editor-toolbar-reopen-comment", "reopenComment", "review", "comments"],
  ["editor-toolbar-delete-comment", "deleteComment", "review", "comments"],
  ["editor-toolbar-show-margins", "toggleShowMargins", "view", "show"],
  [
    "editor-toolbar-show-paragraph-marks",
    "toggleShowParagraphMarks",
    "view",
    "show",
  ],
  ["editor-toolbar-precise-fonts", "togglePreciseFonts", "view", "show"],
] as const;

describe("WordCraft Ribbon parity: first Oasis exposure slice", () => {
  it.each(exposed)(
    "binds %s to the existing %s command in %s/%s",
    (id, command, tab, group) => {
      const item = items.find((candidate) => candidate.id === id);
      expect(item).toBeDefined();
      expect(item?.tab).toBe(tab);
      expect(item?.group).toBe(group);
      expect(item && "command" in item ? item.command : undefined).toBe(
        command,
      );
      expect(OASIS_BUILTIN_COMMANDS).toContain(command);
    },
  );

  it("offers Paste and Paste as Plain Text from the same Ribbon split control", () => {
    const paste = items.find((item) => item.id === "editor-toolbar-paste");
    expect(paste?.type).toBe("split");
    if (paste?.type !== "split")
      throw new Error("Paste split control is missing");
    expect(paste.command).toBe("paste");
    expect(paste.tab).toBe("home");
    expect(paste.group).toBe("clipboard");
    expect(paste.menu.kind).toBe("items");
    if (paste.menu.kind !== "items") throw new Error("Paste menu has no items");
    expect(
      paste.menu.items.map((item) =>
        item.type === "button" ? item.command : undefined,
      ),
    ).toEqual(["paste", "pasteMergeFormatting", "pasteAsPlainText"]);
  });

  it("provides one-shot, continuous, and cancellation commands in the painter split menu", () => {
    const painter = items.find(
      (item) => item.id === "editor-toolbar-format-painter",
    );
    expect(painter?.type).toBe("split");
    if (painter?.type !== "split") throw new Error("Format painter is missing");
    expect(painter.command).toBe("formatPainter");
    expect(painter.menu.kind).toBe("items");
    if (painter.menu.kind !== "items")
      throw new Error("Format painter menu is missing");
    expect(
      painter.menu.items.map((item) =>
        item.type === "button" ? item.command : undefined,
      ),
    ).toEqual([
      "formatPainter",
      "formatPainterContinuous",
      "cancelFormatPainter",
    ]);
  });

  it("shows Review and View only after they have real controls", () => {
    const tabs = buildRibbonTabDefinitions(t, undefined, items).map(
      (tab) => tab.id,
    );
    expect(tabs).toContain("review");
    expect(tabs).toContain("view");
    expect(tabs).toContain("references");
  });

  it("marks document display and change-tracking controls as toggles", () => {
    for (const id of [
      "editor-toolbar-track-changes",
      "editor-toolbar-show-margins",
      "editor-toolbar-show-paragraph-marks",
      "editor-toolbar-precise-fonts",
    ]) {
      expect(items.find((item) => item.id === id)?.type).toBe("toggle");
    }
  });

  it("keeps Insert actions grouped by purpose and avoids a wide Links strip", () => {
    const groups = buildRibbonGroups(items, "insert", t);
    const byId = (id: string) => groups.find((group) => group.id === id)!;
    const ids = (entries: typeof items) => entries.map((item) => item.id);

    expect(ids(byId("tables").largeItems)).toEqual([
      "editor-toolbar-insert-table",
      "editor-toolbar-quick-tables",
    ]);
    expect(ids(byId("illustrations").largeItems)).toEqual([
      "editor-toolbar-insert-image",
      "editor-toolbar-insert-shape",
      "editor-toolbar-insert-chart",
      "editor-toolbar-insert-smartart",
    ]);
    const chart = byId("illustrations").largeItems[2];
    expect(chart?.type).toBe("menu");
    if (chart?.type !== "menu" || chart.content.kind !== "custom") {
      throw new Error("Chart insertion menu is missing");
    }
    expect(OASIS_BUILTIN_COMMANDS).toContain("insertNativeChart");
    const links = byId("links");
    expect(links.largeItems).toEqual([]);
    expect(links.layout).toBe("three-rows");
    expect(ids(links.rows[1])).toEqual(["editor-toolbar-link"]);
    expect(ids(links.rows[2])).toEqual(["editor-toolbar-unlink"]);
    expect(ids(links.rows[3])).toEqual(["editor-toolbar-insert-bookmark"]);
    expect(groups.indexOf(links)).toBeLessThan(
      groups.indexOf(byId("headerFooter")),
    );

    const controls = byId("controls");
    expect(controls.label).toBe("ribbon.group.controls");
    expect(controls.layout).toBe("two-rows");
    expect(ids(controls.rows[1])).toEqual(["editor-toolbar-insert-date"]);
    expect(ids(controls.rows[2])).toEqual([
      "editor-toolbar-insert-content-control",
    ]);
    expect(controls.rows[3]).toEqual([]);
  });

  it("exposes independent header, footer and page numbering controls", () => {
    const group = buildRibbonGroups(items, "insert", t).find(
      (candidate) => candidate.id === "headerFooter",
    )!;
    expect(group.largeItems.map((item) => item.id)).toEqual([
      "editor-toolbar-header-edit",
      "editor-toolbar-footer-edit",
      "editor-toolbar-page-number-menu",
      "editor-toolbar-exit-header-footer",
    ]);
    expect(
      group.largeItems
        .slice(0, 2)
        .map((item) => (item.type === "button" ? item.command : undefined)),
    ).toEqual(["editHeader", "editFooter"]);
    const numbering = group.largeItems[2];
    if (numbering?.type !== "menu" || numbering.content.kind !== "items")
      throw new Error("Page numbering menu is missing");
    expect(
      numbering.content.items.map((item) =>
        item.type === "button" ? item.command : undefined,
      ),
    ).toEqual([
      "placePageNumberTop",
      "placePageNumberBottom",
      "insertPageNumber",
      "insertPageNumberXOfY",
    ]);
    const exit = group.largeItems[3]!;
    const api = (isEnabled: boolean) =>
      ({
        commands: { state: () => ({ isEnabled, isActive: false }) },
      }) as unknown as ToolbarActionApi;
    expect(exit.isVisible?.(api(false))).toBe(false);
    expect(exit.isVisible?.(api(true))).toBe(true);
  });

  it("balances References field commands across three rows and collapses them first", () => {
    const groups = buildRibbonGroups(items, "references", t);
    const fields = groups.find((group) => group.id === "fields")!;
    expect(fields.layout).toBe("three-rows");
    expect(
      [1, 2, 3].map((row) => fields.rows[row as 1 | 2 | 3].length),
    ).toEqual([5, 5, 4]);
    expect(fields.resizePolicy.priority).toBeLessThan(
      groups.find((group) => group.id === "tableOfContents")!.resizePolicy
        .priority,
    );
    expect(fields.resizePolicy.collapsedIcon).toBe("markIndexEntryGlyph");
  });

  it("packs table insertion and deletion into three compact rows", () => {
    const groups = buildRibbonGroups(items, "tableLayout", t);
    const rows = groups.find((group) => group.id === "rowsColumns")!;
    expect(rows.largeItems).toHaveLength(0);
    expect(rows.layout).toBe("three-rows");
    expect([1, 2, 3].map((row) => rows.rows[row as 1 | 2 | 3].length)).toEqual([
      3, 2, 3,
    ]);
    expect(rows.resizePolicy.states).toContain("compact");
    expect(rows.resizePolicy.compactLabels).toBe("hide");
    const dimensions = groups.find((group) => group.id === "dimensions")!;
    expect(dimensions.grid?.columns).toBe(2);
  });

  it("does not introduce duplicate toolbar ids", () => {
    const ids = items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("keeps Paste large beside a compact three-command stack and separates history", () => {
    const paste = items.find((item) => item.id === "editor-toolbar-paste");
    expect(paste && "ribbonSize" in paste ? paste.ribbonSize : undefined).toBe(
      "large",
    );
    expect(paste?.ribbonGroupLayout).toBe("compact");
    for (const [id, row] of [
      ["cut", 1],
      ["copy", 2],
      ["format-painter", 3],
    ] as const) {
      const item = items.find((item) => item.id === `editor-toolbar-${id}`);
      expect(item?.row).toBe(row);
      expect(
        item && "ribbonSize" in item ? item.ribbonSize : undefined,
      ).not.toBe("large");
    }
    expect(items.find((item) => item.id === "editor-toolbar-undo")?.group).toBe(
      "history",
    );
    expect(items.find((item) => item.id === "editor-toolbar-redo")?.group).toBe(
      "history",
    );
  });

  it("strips CSS fallback stacks from font-family display labels while preserving values", () => {
    const mockApi = {
      commands: {
        state: () => ({ isEnabled: true, isActive: false, value: undefined }),
      },
    } as unknown as ToolbarActionApi;
    const options = fontFamilyOptions(mockApi);
    const calibri = options.find((opt) => opt.value === "Calibri, sans-serif");
    const openSans = options.find(
      (opt) => opt.value === "Open Sans, sans-serif",
    );
    expect(calibri?.label).toBe("Calibri");
    expect(openSans?.label).toBe("Open Sans");
  });

  it("renders Design page-background and formatting actions as large buttons with custom icons", () => {
    const expected = [
      ["editor-toolbar-design-themes", "themes"],
      ["editor-toolbar-design-default", "designDefault"],
      ["editor-toolbar-design-watermark", "watermark"],
      ["editor-toolbar-design-page-color", "pageColor"],
      ["editor-toolbar-design-page-borders", "pageBorders"],
    ] as const;
    for (const [id, iconName] of expected) {
      const item = items.find((candidate) => candidate.id === id);
      expect(item).toMatchObject({
        tab: "design",
        row: 1,
        ribbonSize: "large",
        iconName,
      });
    }
  });

  it("places Symbols as the rightmost group on the Insert tab", () => {
    const groups = buildRibbonGroups(items, "insert", t);
    expect(groups.at(-1)?.id).toBe("symbols");
  });

  it("compacts Comments before Changes and Tracking on the Review tab", () => {
    const groups = buildRibbonGroups(items, "review", t).filter((group) =>
      ["tracking", "changes", "comments"].includes(group.id),
    );
    const resolved = resolveResponsiveRibbonGroups(groups, 650, {
      tracking: { full: 220, compact: 150, collapsed: 68 },
      changes: { full: 220, compact: 150, collapsed: 68 },
      comments: { full: 420, compact: 180, collapsed: 68 },
    });
    expect(resolved.map((g) => [g.id, g.resizeState])).toEqual([
      ["tracking", "full"],
      ["changes", "full"],
      ["comments", "compact"],
    ]);
  });

  it("collapses the proofing group at narrow widths", () => {
    const groups = buildRibbonGroups(items, "review", t).filter((group) =>
      ["proofing", "language"].includes(group.id),
    );
    expect(groups.map((group) => group.id)).toEqual(["proofing", "language"]);
    const resolved = resolveResponsiveRibbonGroups(groups, 140);
    expect(resolved.find((g) => g.id === "proofing")!.resizeState).toBe(
      "collapsed",
    );
  });
});
