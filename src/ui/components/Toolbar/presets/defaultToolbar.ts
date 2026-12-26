import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { withDefaultRibbonPlacement } from "./defaultToolbar/ribbonPlacements.js";
import { appendDesignItems } from "./defaultToolbar/designItems.js";
import { appendFileItems } from "./defaultToolbar/fileItems.js";
import { appendHomeItems } from "./defaultToolbar/homeItems.js";
import { appendInsertItems } from "./defaultToolbar/insertItems.js";
import { appendImageFormatItems } from "./defaultToolbar/imageFormatItems.js";
import { appendSmartArtItems } from "./defaultToolbar/smartArtItems.js";
import { appendChartItems } from "./defaultToolbar/chartItems.js";
import { appendParagraphItems } from "./defaultToolbar/paragraphItems.js";
import { appendReferencesItems } from "./defaultToolbar/referencesItems.js";
import { appendReviewItems } from "./defaultToolbar/reviewItems.js";
import { appendViewItems } from "./defaultToolbar/viewItems.js";
import { appendTableItems } from "./defaultToolbar/tableItems.js";
import { appendSectionItems } from "./defaultToolbar/sectionItems.js";

/**
 * The built-in toolbar, expressed as data. Every item dispatches through the
 * command registry (the single source of truth) — the editor uses the same
 * public contribution API clients use. Load each item into a registry via
 * `registry.register` (see Toolbar bootstrap).
 */
export function createDefaultToolbarPreset(t: TranslateFn): ToolbarItem[] {
  const items: ToolbarItem[] = [];

  appendDesignItems(items, t);
  appendFileItems(items);
  appendHomeItems(items, t);
  appendInsertItems(items, t);
  appendImageFormatItems(items);
  appendSmartArtItems(items);
  appendChartItems(items);
  appendParagraphItems(items);
  appendReferencesItems(items);
  appendReviewItems(items, t);
  appendViewItems(items);
  appendTableItems(items, t);
  appendSectionItems(items);
  return withDefaultRibbonPlacement(items);
}
