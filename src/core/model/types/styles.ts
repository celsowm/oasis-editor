/**
 * Style-related types: per-run text formatting, per-paragraph layout, and the
 * named-style registry used for cascading inheritance.
 */
import type {
  EditorBorderStyle,
  EditorDocxWidthValue,
  EditorEmphasisMark,
  EditorGlow,
  EditorLigatures,
  EditorNumberForm,
  EditorNumberSpacing,
  EditorParagraphListStyle,
  EditorPropertyRevision,
  EditorReflection,
  EditorStructuralRevision,
  EditorTabStop,
  EditorTextFill,
  EditorTextLanguage,
  EditorTextOutline,
  EditorTextShadow,
  EditorUnderlineStyle,
} from "./primitives.js";

export interface EditorTextStyle {
  styleId?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  underlineStyle?: EditorUnderlineStyle | null;
  underlineColor?: string | null;
  strike?: boolean;
  doubleStrike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  smallCaps?: boolean;
  allCaps?: boolean;
  hidden?: boolean;
  noProof?: boolean;
  webHidden?: boolean;
  specVanish?: boolean;
  /** `w:rtl`: run flows right-to-left. */
  rtl?: boolean;
  /** `w:cs`: run is complex-script text. */
  complexScript?: boolean;
  /** `w:snapToGrid` (run): snap characters to the document grid. Defaults on. */
  snapToGrid?: boolean;
  /** `w:fitText`: compress/expand the run to this target width (in pt). */
  fitText?: number | null;
  /** `w:em`: emphasis mark drawn above (or below for `underDot`) each glyph. */
  emphasisMark?: EditorEmphasisMark | null;
  /** `w:bdr`: border box drawn around the run's text. */
  textBorder?: EditorBorderStyle | null;
  /** `w:outline`: hollow/outlined glyphs. */
  outline?: boolean;
  /** `w:shadow`: drop shadow behind glyphs. */
  shadow?: boolean;
  /** `w:emboss`: raised (embossed) glyphs. */
  emboss?: boolean;
  /** `w:imprint`: engraved glyphs. */
  imprint?: boolean;
  textEffect?: string | null;
  characterScale?: number | null;
  characterSpacing?: number | null;
  baselineShift?: number | null;
  kerningThreshold?: number | null;
  ligatures?: EditorLigatures | null;
  numberSpacing?: EditorNumberSpacing | null;
  numberForm?: EditorNumberForm | null;
  stylisticSet?: number | null;
  contextualAlternates?: boolean;
  /** Word alignment tab, relative to the column margins or paragraph indents. */
  positionalTab?: {
    alignment: "left" | "center" | "right";
    relativeTo: "margin" | "indent";
    leader?: EditorTabStop["leader"];
  };
  fontFamily?: string | null;
  fontSize?: number | null;
  color?: string | null;
  /** `w14:textFill` — supersedes `color` when present (solid or gradient glyph fill). */
  textFill?: EditorTextFill | null;
  /** `w14:textOutline` — real stroke on glyphs, supersedes the boolean `outline` when present. */
  textOutline?: EditorTextOutline | null;
  /** `w14:shadow` — text shadow with blur, distance, direction, and color. */
  textShadow?: EditorTextShadow | null;
  /** `w14:glow` — glow halo radiating from glyphs. */
  glow?: EditorGlow | null;
  /** `w14:reflection` — mirrored copy of glyphs fading below the baseline. */
  reflection?: EditorReflection | null;
  /**
   * `w14:scene3d` — opaque serialized XML preserved verbatim for round-trip.
   * 3D scene/camera is not rendered on any surface; the blob is re-emitted so
   * the property is never silently dropped.
   */
  scene3dXml?: string | null;
  /**
   * `w14:props3d` — opaque serialized XML preserved verbatim for round-trip.
   * 3D extrusion/bevel material is not rendered; re-emitted to avoid data loss.
   */
  props3dXml?: string | null;
  highlight?: string | null;
  shading?: string | null;
  language?: EditorTextLanguage | null;
  link?: string | null;
  /** Previous direct run properties from `w:rPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorTextStyle>;
}

export interface EditorParagraphStyle {
  styleId?: string;
  /** `w:pPr/w:numPr`: a paragraph using this style becomes a list item. */
  list?: EditorParagraphListStyle;
  /** Word's w:numId=0 cancels numbering inherited from a paragraph style. */
  suppressNumbering?: boolean;
  align?:
    | "left"
    | "center"
    | "right"
    | "justify"
    | "start"
    | "end"
    | "distribute"
    | "thaiDistribute";
  spacingBefore?: number | null;
  spacingAfter?: number | null;
  contextualSpacing?: boolean;
  /**
   * Line spacing value. Interpretation depends on `lineRule`:
   * - `auto`/absent: multiplier of single line spacing (e.g. 1.15).
   * - `exact`/`atLeast`: absolute height in px.
   */
  lineHeight?: number | null;
  /** `w:spacing/@w:lineRule`. Defaults to `auto` (multiplier) when absent. */
  lineRule?: "auto" | "exact" | "atLeast" | null;
  lineGridPitch?: number | null;
  lineGridType?: "lines" | "linesAndChars" | "snapToChars" | null;
  /** Section character grid adjustment in 1/4096 pt. */
  gridCharSpace?: number;
  snapToGrid?: boolean;
  indentLeft?: number | null;
  indentRight?: number | null;
  indentFirstLine?: number | null;
  indentHanging?: number | null;
  /** OOXML character-based indents in hundredths of the paragraph em. */
  indentChars?: {
    left?: number;
    right?: number;
    firstLine?: number;
    hanging?: number;
  } | null;
  /** `w:mirrorIndents`: swap left/right indents on facing pages. */
  mirrorIndents?: boolean;
  shading?: string | null;
  borderTop?: EditorBorderStyle | null;
  borderRight?: EditorBorderStyle | null;
  borderBottom?: EditorBorderStyle | null;
  borderLeft?: EditorBorderStyle | null;
  tabs?: EditorTabStop[] | null;
  pageBreakBefore?: boolean;
  keepWithNext?: boolean;
  keepLinesTogether?: boolean;
  widowControl?: boolean;
  /** `w:textDirection/@w:val`: paragraph flow direction (vertical text). */
  textDirection?: "lrTb" | "tbRl" | "btLr" | "lrTbV" | "tbRlV" | null;
  /** `w:outlineLvl/@w:val`: outline level 0–8 (0 = Heading 1 … 8 = Heading 9). */
  outlineLevel?: number | null;
  /**
   * Paragraph decorations. These are mostly CJK typography, RTL, and
   * legacy/positional flags whose value to the editor is faithful round-trip
   * rather than on-canvas rendering. Booleans follow the same convention as
   * the rest of this interface: the stored value reflects the OOXML state and
   * export honors explicit `w:val="0"`.
   */
  /** `w:suppressLineNumbers/@w:val`: omit this paragraph from section line numbering. */
  suppressLineNumbers?: boolean;
  /** `w:suppressAutoHyphens/@w:val`: disable auto-hyphenation for this paragraph. */
  suppressAutoHyphens?: boolean;
  /** `w:bidi/@w:val`: paragraph flows right-to-left. */
  bidi?: boolean;
  /** `w:kinsoku/@w:val`: East Asian line-breaking rule (default on). */
  kinsoku?: boolean;
  /** `w:wordWrap/@w:val`: allow a Latin word to break across lines (default on). */
  wordWrap?: boolean;
  /** `w:overflowPunct/@w:val`: allow punctuation to overflow the margin (default on). */
  overflowPunct?: boolean;
  /** `w:topLinePunct/@w:val`: compress leading punctuation at line start. */
  topLinePunct?: boolean;
  /** `w:autoSpaceDE/@w:val`: auto-space between East Asian and Latin text (default on). */
  autoSpaceDE?: boolean;
  /** `w:autoSpaceDN/@w:val`: auto-space between East Asian and digits (default on). */
  autoSpaceDN?: boolean;
  /** `w:adjustRightInd/@w:val`: adjust right indent for character grid (default on). */
  adjustRightInd?: boolean;
  /** `w:textAlignment/@w:val`: vertical alignment of text within the line. */
  textAlignment?: "auto" | "top" | "center" | "baseline" | "bottom" | null;
  /** `w:textboxTightWrap/@w:val`: tight wrap behavior for text boxes. */
  textboxTightWrap?:
    "none" | "allLines" | "firstLineOnly" | "firstLastLine" | null;
  /** `w:divId/@w:val`: HTML-div mapping id (preserve only). */
  divId?: number | null;
  /** `w:cnfStyle/@w:val`: conditional style flags (table-style context). */
  conditionalStyle?: EditorTableConditionalFlags | null;
  /** `w:pBdr/w:between`: border drawn between adjacent matching paragraphs. */
  borderBetween?: EditorBorderStyle | null;
  /** `w:pBdr/w:bar`: vertical bar border at the left of the paragraph. */
  borderBar?: EditorBorderStyle | null;
  /**
   * `w:framePr` — opaque serialized XML preserved verbatim for round-trip when
   * the frame is not a drop cap. Drop-cap frames are owned by `dropCap`; every
   * other `w:framePr` (positioned text frame) is re-emitted so the property is
   * never silently dropped. Not rendered on any surface.
   */
  framePrXml?: string | null;
  /** Previous paragraph properties from `w:pPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorParagraphStyle>;
}

/** Row properties from a conditional format's `w:trPr`. */
export interface EditorConditionalRowStyle {
  isHeader?: boolean;
  height?: number | string;
  heightRule?: "auto" | "exact" | "atLeast";
  cantSplit?: boolean;
  hidden?: boolean;
}

export interface EditorTableCellStyle {
  shading?: string;
  width?: number | string;
  borderTop?: EditorBorderStyle;
  borderRight?: EditorBorderStyle;
  borderBottom?: EditorBorderStyle;
  borderLeft?: EditorBorderStyle;
  /** Bidi-aware leading/trailing borders (`w:start` / `w:end`). */
  borderStart?: EditorBorderStyle;
  borderEnd?: EditorBorderStyle;
  /** Diagonal cell borders (`w:tl2br` / `w:tr2bl`). */
  borderTopLeftToBottomRight?: EditorBorderStyle;
  borderTopRightToBottomLeft?: EditorBorderStyle;
  padding?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  /** Bidi-aware leading/trailing margins (`w:start` / `w:end`). */
  paddingStart?: number;
  paddingEnd?: number;
  verticalAlign?: "top" | "middle" | "bottom";
  horizontalAlign?: "left" | "center" | "right" | "justify";
  /** `w:tcPr/w:textDirection/@w:val`: cell text flow direction (vertical text). */
  textDirection?: "lrTb" | "tbRl" | "btLr" | "lrTbV" | "tbRlV" | null;
  /** `w:noWrap`: prevent normal wrapping inside the cell. */
  noWrap?: boolean;
  /** `w:tcFitText`: request Word-style text fitting within the cell width. */
  fitText?: boolean;
  /** `w:hideMark`: hide the cell-end marker for layout. */
  hideMark?: boolean;
  /** `w:headers/@w:val`: semantic header cell references. */
  headers?: string;
  /** Structural `cellIns`/`cellDel`/`cellMerge` revision. */
  revision?: EditorStructuralRevision;
  /** Previous cell properties from `w:tcPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorTableCellStyle>;
}

export interface EditorTableConditionalFormat {
  shading?: string;
  /** Run formatting (bold/color) from the conditional's `w:rPr`. */
  textStyle?: EditorTextStyle;
  /** Cell borders from the conditional's `w:tcPr/w:tcBorders`. */
  borders?: {
    borderTop?: EditorBorderStyle;
    borderRight?: EditorBorderStyle;
    borderBottom?: EditorBorderStyle;
    borderLeft?: EditorBorderStyle;
  };
  /** Paragraph properties from the conditional's `w:pPr`. */
  paragraphStyle?: EditorParagraphStyle;
  /** Row properties from the conditional's `w:trPr`. */
  rowStyle?: EditorConditionalRowStyle;
  /** Full cell properties from conditional `w:tcPr`. */
  cellStyle?: EditorTableCellStyle;
  /** Conditional table properties from `w:tblPr`. */
  tableStyle?: EditorTableStyle;
}

export type EditorTableConditionalType =
  | "wholeTable"
  | "band1Horz"
  | "band2Horz"
  | "band1Vert"
  | "band2Vert"
  | "firstCol"
  | "lastCol"
  | "firstRow"
  | "lastRow"
  | "nwCell"
  | "neCell"
  | "swCell"
  | "seCell";

export type EditorTableConditionalFlags = Partial<
  Record<EditorTableConditionalType, boolean>
>;

/** Typed `w:tblpPr` positioning for a table whose text wrapping is "around". */
export interface EditorTableFloatingLayout {
  /** Horizontal positioning reference (`w:horzAnchor`). */
  horizontalAnchor?: "margin" | "page" | "text";
  /** Vertical positioning reference (`w:vertAnchor`). */
  verticalAnchor?: "margin" | "page" | "text";
  /** Explicit horizontal offset in points (`w:tblpX`, originally twips). */
  x?: number;
  /** Explicit vertical offset in points (`w:tblpY`, originally twips). */
  y?: number;
  /** Aligned horizontal position (`w:tblpXSpec`). */
  xAlign?: "left" | "center" | "right" | "inside" | "outside";
  /** Aligned vertical position (`w:tblpYSpec`). */
  yAlign?: "top" | "center" | "bottom" | "inside" | "outside";
  /** Text-wrap distances in points. */
  distanceTop?: number;
  distanceRight?: number;
  distanceBottom?: number;
  distanceLeft?: number;
}

export interface EditorTableStyle {
  styleId?: string;
  width?: EditorDocxWidthValue;
  align?: "left" | "center" | "right";
  indentLeft?: EditorDocxWidthValue;
  layout?: "fixed" | "autofit";
  cellSpacing?: EditorDocxWidthValue;
  borders?: {
    borderTop?: EditorBorderStyle;
    borderRight?: EditorBorderStyle;
    borderBottom?: EditorBorderStyle;
    borderLeft?: EditorBorderStyle;
    borderInsideH?: EditorBorderStyle;
    borderInsideV?: EditorBorderStyle;
  };
  pageBreakBefore?: boolean;
  /** `w:bidiVisual`: visually order table columns right-to-left. */
  bidiVisual?: boolean;
  /** `w:tblOverlap/@w:val`: floating-table overlap behavior. */
  tblOverlap?: "overlap" | "never";
  /** `w:tblCellMar`: default margins for cells unless overridden by `w:tcMar`. */
  defaultCellMargins?: {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
    start?: number;
    end?: number;
  };
  /** Typed `w:tblpPr` floating-table position and wrap distances. */
  floating?: EditorTableFloatingLayout;
  /** Table alt text title, corresponding to Word's table properties Alt Text title. */
  altTitle?: string;
  /** Table alt text description, corresponding to Word's table properties Alt Text description. */
  altDescription?: string;
  /** Previous table properties from `w:tblPrChange`. */
  revision?: EditorPropertyRevision<EditorTableStyle>;
  /** `w:tblStyleRowBandSize` — rows per horizontal band (default 1). */
  rowBandSize?: number;
  /** `w:tblStyleColBandSize` — columns per vertical band (default 1). */
  colBandSize?: number;
  /** Keyed by conditional type ("firstRow", "lastRow", "band1Horz", etc.). */
  conditionalFormats?: Record<string, EditorTableConditionalFormat>;
  /** `w:tblLook` flags from the instance table; preserved for re-export. */
  tblLook?: {
    firstRow: boolean;
    lastRow: boolean;
    firstCol: boolean;
    lastCol: boolean;
    noHBand: boolean;
    noVBand: boolean;
  };
}

/** Stable semantic identity; independent of the stored style ID and locale. */
export type BuiltinStyleId =
  | "normal"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "heading5"
  | "heading6"
  | "heading7"
  | "heading8"
  | "heading9"
  | "title"
  | "subtitle"
  | "caption"
  | "quote"
  | "emphasis"
  | "strong"
  | "header"
  | "footer"
  | "footnoteText"
  | "footnoteReference";

export interface EditorNamedStyle {
  id: string;
  name: string;
  type: "paragraph" | "character" | "table";
  /** Semantic built-in identity, persisted independently of the display name. */
  builtinStyle?: BuiltinStyleId;
  /** Explicit OOXML w:customStyle, when available. */
  customStyle?: boolean;
  isDefault?: boolean;
  /** Properties inherited from DOCX docDefaults, below table styles in the cascade. */
  docDefaultParagraphKeys?: (keyof EditorParagraphStyle)[];
  basedOn?: string;
  nextStyle?: string;
  /** Word quick-style gallery metadata (`w:qFormat`). */
  qFormat?: boolean;
  /** Lower values appear earlier in Word's quick-style gallery. */
  uiPriority?: number;
  /** Hide the style from style-selection user interfaces. */
  semiHidden?: boolean;
  /** Reveal a semi-hidden style after it is used by document content. */
  unhideWhenUsed?: boolean;
  paragraphStyle?: EditorParagraphStyle;
  textStyle?: EditorTextStyle;
  tableStyle?: EditorTableStyle;
}
