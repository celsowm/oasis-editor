/** Display-for-Review rendering mode for tracked revisions. */
export type ReviewDisplayMode = "all" | "final" | "original" | "simple";

/**
 * Editor state: the live, mutable view over a document. Composed of the
 * document itself, the current selection and presentation toggles.
 */
import type { EditorDocument } from "./types/document.js";
import type {
  EditorPosition,
  EditorSelection,
  EditorEditingZone,
} from "./types/selection.js";
import type { HeaderFooterStoryKind } from "./headerFooterStories.js";

export interface EditorState {
  document: EditorDocument;
  selection: EditorSelection;
  /** Transient selected SmartArt node; not part of the document or DOCX. */
  smartArtNodeSelection?: { runId: string; nodeId: string };
  activeSectionIndex?: number;
  activeZone?: EditorEditingZone;
  /**
   * Current user name used to match named permission-range exceptions
   * (`w:permStart/@w:ed`). `everyone` exceptions need no author.
   */
  author?: string;
  /**
   * Identifies the footnote currently being edited when `activeZone === "footnote"`.
   * Ignored for other zones.
   */
  activeFootnoteId?: string;
  /**
   * Which header/footer story is being edited when `activeZone` is `"header"`
   * or `"footer"`. Defaults to `"default"` for those zones.
   */
  activeHeaderFooterStory?: HeaderFooterStoryKind;
  trackChangesEnabled?: boolean;
  showMargins?: boolean;
  showParagraphMarks?: boolean;
  /** Presentation toggle: show field instructions instead of cached results. */
  showFieldCodes?: boolean;
  /** Presentation toggle: display hidden (`w:vanish`/`w:specVanish`) text on canvas. */
  showHiddenText?: boolean;
  /**
   * Display for Review: how tracked revisions render in the canvas.
   *   "all"      — show markup (default)
   *   "final"    — render as accepted (insertions kept, deletions dropped)
   *   "original" — render as rejected (insertions dropped, deletions restored)
   *   "simple"   — render as accepted (final text) with margin change bars
   *                instead of inline insert/delete decorations
   * Presentation only; the underlying revision marks are untouched.
   */
  reviewDisplayMode?: ReviewDisplayMode;
  /** Presentation toggle for painting tracked revisions (default on). */
  showRevisionMarkup?: boolean;
  /**
   * Show Markup presentation filters (Review > Tracking). View only: they
   * never touch revision data or DOCX output.
   * Paint insertions (default on). */
  showMarkupInsertions?: boolean;
  /** Paint deletions (default on). */
  showMarkupDeletions?: boolean;
  /** Paint comment highlights (default on). */
  showMarkupComments?: boolean;
  /** Paint run-level formatting (property) revisions (default on). */
  showMarkupFormatting?: boolean;
  /**
   * Visible markup authors. `undefined` means every author is visible;
   * an array is the explicit author allow-list.
   */
  markupAuthors?: string[];
}

export type { EditorPosition, EditorSelection, EditorEditingZone };
