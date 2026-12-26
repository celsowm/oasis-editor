// Neutral UI-contribution vocabulary owned by the core. These describe *where*
// a plugin contribution lands in a ribbon-style toolbar without depending on any
// concrete toolbar implementation, keeping the core free of `src/ui` imports
// (DIP). The toolbar layer re-exports these from its schema for convenience, but
// they are defined here so `core/plugin.ts` can stay UI-agnostic.

import type { CommandRef } from "@/core/commands/CommandRef.js";

export const RIBBON_TABS = [
  "file",
  "home",
  "insert",
  "design",
  "draw",
  "layout",
  "references",
  "review",
  "collaboration",
  "protection",
  "view",
  "tableDesign",
  "tableLayout",
  "imageFormat",
  "chartDesign",
  "smartArtDesign",
  "plugins",
  "ai",
] as const;

export type RibbonTabId = (typeof RIBBON_TABS)[number];

/**
 * Contextual tabs are hidden from the tab strip unless their gating command
 * reports `isActive`. This mirrors Word's contextual ribbons (e.g. table tools
 * that appear only when the caret is inside a table). The mapping is
 * UI-agnostic: the value is the command id whose `isActive` state gates the tab.
 */
export const CONTEXTUAL_TABS: Partial<Record<RibbonTabId, string>> = {
  // A directly selected SmartArt inside a table takes precedence over table tools.
  smartArtDesign: "smartArtContext",
  tableDesign: "tableContext",
  tableLayout: "tableContext",
  imageFormat: "imageContext",
  chartDesign: "chartContext",
};
export type RibbonRow = 1 | 2 | 3;
/**
 * Group row arrangement. `three-rows` and `compact` are opt-in; existing
 * two-row contributions retain their layout. `compact` is the Office
 * "large action + small-command stack" shape (stacked rows, icon-led inline).
 */
export type RibbonGroupLayout = "two-rows" | "three-rows" | "compact";
/** Intrinsic shared columns for intentional paired action rows. */
export interface RibbonGroupGrid {
  columns: number;
  /** Rows occupied by one action spanning the whole grid. */
  fullRows?: readonly RibbonRow[];
}
export type RibbonSize = "normal" | "large";
export type RibbonGroupResizeState = "full" | "compact" | "collapsed";

export interface RibbonGroupResizePolicy {
  states?: RibbonGroupResizeState[];
  /** Lower priorities reduce first; compact states precede group collapse. */
  priority?: number;
  compactMinWidth?: number;
  collapsedMinWidth?: number;
  collapsedIcon?: string;
  compactLabels?: "show" | "hide";
  /** Dialog launcher: command to execute when the group launcher is clicked. */
  launcher?: CommandRef;
  /** Launcher tooltip/label (defaults to group label + " options"). */
  launcherTooltip?: string;
}
