import type {
  EditorLayoutFragment,
  EditorMathSettings,
  EditorNamedStyle,
  EditorParagraphNode,
  EditorTextStyle,
} from "@/core/model.js";
import type {
  FloatingExclusionRect,
  HyphenationLayoutOptions,
} from "@/core/engine.js";

export interface MeasuredChar {
  char: string;
  offset: number;
  width: number;
  /** Added between scripts. Omitted where a line breaks at this boundary. */
  scriptGap?: number;
  glyphOffset?: number;
  /**
   * Height (px) of the inline object (image/text box) this char stands in for,
   * so the line can grow to fit it. Undefined for normal text and floating
   * objects (which are taken out of flow).
   */
  objectHeight?: number;
  isMath?: boolean;
  rubyGroup?: string;
  /**
   * Effective text style of the run this char belongs to (shared reference).
   * Used by automatic hyphenation to measure the hyphen glyph and resolve the
   * hyphenation language; absent for inline-object placeholders.
   */
  style?: EditorTextStyle;
}

export interface MeasuredToken {
  kind: "text" | "whitespace" | "newline";
  chars: MeasuredChar[];
  width: number;
}

export interface TextMeasureOptions {
  paragraph: EditorParagraphNode;
  fragments: EditorLayoutFragment[];
  styles?: Record<string, EditorNamedStyle>;
  contentWidth?: number;
  defaultTabStop?: number;
  exclusions?: FloatingExclusionRect[];
  hyphenation?: HyphenationLayoutOptions;
  /** Document-wide equation options from `m:mathPr`. */
  mathSettings?: EditorMathSettings;
  /**
   * Word 2013+ (compatibility mode 15): a justified line may shrink its spaces
   * by up to 20% to fit more text (never on lines with tabs).
   */
  justifySpaceShrink?: boolean;
  expandSoftBreaks?: boolean;
}
