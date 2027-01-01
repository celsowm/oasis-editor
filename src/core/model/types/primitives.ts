/**
 * Primitive building blocks shared across the editor model: borders, tabs,
 * image run data, footnote references, revisions, fields, list styles.
 * Kept dependency-free so it can be imported by every other model module
 * without risk of circular imports.
 */
import type { NumberFormatToken } from "@/ooxml/word/numberFormat.js";

export type EditorUnderlineStyle =
  | "single"
  | "double"
  | "thick"
  | "dotted"
  | "dottedHeavy"
  | "dash"
  | "dashedHeavy"
  | "dashLong"
  | "dashLongHeavy"
  | "dotDash"
  | "dashDotHeavy"
  | "dotDotDash"
  | "dashDotDotHeavy"
  | "wave"
  | "wavyHeavy"
  | "wavyDouble"
  | "words";

export type EditorLigatures =
  "none" | "standard" | "contextual" | "historical" | "standardContextual";

export type EditorNumberSpacing = "default" | "proportional" | "tabular";
export type EditorNumberForm = "default" | "lining" | "oldStyle";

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
  /** `w:rFonts/@w:ascii`: font for basic Latin characters. */
  fontFamilyAscii?: string | null;
  /** `w:rFonts/@w:hAnsi`: font for high-ANSI Latin characters. */
  fontFamilyHAnsi?: string | null;
  /** `w:rFonts/@w:eastAsia`: font for East Asian characters. */
  fontFamilyEastAsia?: string | null;
  /** `w:rFonts/@w:cs`: font for complex-script characters. */
  fontFamilyCs?: string | null;
  fontSize?: number | null;
  /** `w:szCs`: complex-script font size in CSS px. */
  fontSizeCs?: number | null;
  /** `w:bCs`: complex-script bold override. */
  boldCs?: boolean;
  /** `w:iCs`: complex-script italic override. */
  italicCs?: boolean;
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
  /** `w:shd` pattern foreground/val when the fill is not a plain clear fill. */
  shadingPattern?: EditorShadingPattern | null;
  language?: EditorTextLanguage | null;
  /** `w:eastAsianLayout`: East Asian combined text (two-line / horizontal-in-vertical). */
  eastAsianLayout?: EditorEastAsianLayout | null;
  link?: string | null;
  /** `w:hyperlink/@w:tooltip`: screen tip shown for the hyperlink. */
  linkTooltip?: string | null;
  /** `w:hyperlink/@w:history`: mark the link as visited when followed. */
  linkHistory?: boolean | null;
  /** `w:hyperlink/@w:docLocation`: location within the target document. */
  linkDocLocation?: string | null;
  /** Previous direct run properties from `w:rPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorTextStyle>;
}

/** Ruby (phonetic guide) annotation over base text, from `w:ruby`. */
export type EditorRubyAlign =
  | "center"
  | "distributeLetter"
  | "distributeSpace"
  | "left"
  | "right"
  | "rightVertical";

export interface EditorRubyData {
  /** Annotation text (`w:rt`). */
  ruby: string;
  align: EditorRubyAlign;
  /** Ruby text size in points (`w:hps`). */
  size: number;
  /** Base baseline to ruby baseline, in points (`w:hpsRaise`). */
  raise: number;
  /** Base text size the ruby was set for, in points (`w:hpsBaseText`). */
  baseSize: number;
  /** `w:lid` language tag, e.g. `ja-JP`. */
  lang?: string;
  /** Formatting of the ruby text over the base run's formatting. */
  styles?: EditorTextStyle;
  /** Independently formatted text runs in either row of an imported guide. */
  baseRuns?: Array<{ text: string; styles?: EditorTextStyle }>;
  readingRuns?: Array<{ text: string; styles?: EditorTextStyle }>;
  /** Imported markup cannot be represented by the editable model. */
  restricted?: boolean;
}

export interface EditorTextLanguage {
  value?: string | null;
  eastAsia?: string | null;
  bidi?: string | null;
}

/** `w:eastAsianLayout`: East Asian combined text (two-line / horizontal-in-vertical). */
export interface EditorEastAsianLayout {
  /** `w:eastAsianLayout/@w:combine`: combine glyphs into two lines. */
  combine?: boolean;
  /** `w:eastAsianLayout/@w:combineBrackets`: brackets used around combined text. */
  combineBrackets?: string | null;
  /** `w:eastAsianLayout/@w:vert`: vertical text orientation. */
  vert?: boolean;
  /** `w:eastAsianLayout/@w:vertCompress`: compress vertically combined text. */
  vertCompress?: boolean;
}

/** One `w:lsdException` entry inside `w:latentStyles`. */
export interface EditorLsdException {
  /** Style name (e.g. "Heading 1", "Normal (Web)"). */
  name: string;
  /** Whether the exception is locked. */
  locked?: boolean;
  /** UI priority for sorting in the styles pane. */
  priority?: number;
  /** Whether the style is hidden by default. */
  semiHidden?: boolean;
  /** Whether the style shows when used. */
  unhideWhenUsed?: boolean;
  /** Whether the style appears in the quick styles gallery. */
  qFormat?: boolean;
}

/** `w:latentStyles`: document-level latent style definitions and defaults. */
export interface EditorLatentStyles {
  /** Default state for latent styles not listed as exceptions. */
  defaultState?: boolean;
  /** Default UI priority for latent styles. */
  defUIPriority?: number;
  /** Default semi-hidden state. */
  defSemiHidden?: boolean;
  /** Default unhide-when-used state. */
  defUnhideWhenUsed?: boolean;
  /** Default quick-format state. */
  defQFormat?: boolean;
  /** Number of latent style definitions. */
  count?: number;
  /** Default locked state. */
  defLockedState?: boolean;
  /** Per-style exceptions (`w:lsdException` entries). */
  exceptions?: EditorLsdException[];
}

/** `w:shd` pattern foreground over a background fill. */
export interface EditorShadingPattern {
  /** OOXML `w:val` pattern token (solid, pct25, horzStripe, ...). */
  pattern: string;
  /** Pattern foreground color (`w:color`), resolved from theme when needed. */
  foreground?: string;
}

export interface EditorBorderStyle {
  width: number; // in pt
  type: "solid" | "dashed" | "dotted" | "none";
  color: string;
  /** Original `w:val` when a double/art/other border style maps to `type`. */
  sourceStyle?: string;
}

/** `w:em/@w:val`: the emphasis mark drawn over each glyph of a run. */
export type EditorEmphasisMark =
  "dot" | "comma" | "circle" | "underDot" | "none";

/** DrawingML/w14 color transform names. Values are normalized (percentages 0–1, angles degrees). */
export type EditorColorTransformType =
  | "tint"
  | "shade"
  | "lumMod"
  | "lumOff"
  | "satMod"
  | "satOff"
  | "hueMod"
  | "hueOff"
  | "comp"
  | "inv"
  | "gray"
  | "gamma"
  | "invGamma"
  | "red"
  | "redMod"
  | "redOff"
  | "green"
  | "greenMod"
  | "greenOff"
  | "blue"
  | "blueMod"
  | "blueOff";

export interface EditorColorTransform {
  type: EditorColorTransformType;
  value?: number;
}

/** One color stop in a `w14:gradFill` gradient. `position` is 0–1 (0 = start, 1 = end). */
export interface EditorGradientStop {
  position: number;
  color: string;
  alpha?: number;
  /** Original color before transforms, kept for round-trip. */
  baseColor?: string;
  transforms?: EditorColorTransform[];
}

/**
 * `w14:textFill` — rich glyph fill that supersedes the plain `w:color`.
 * Supports solid colors (with alpha/transforms) and linear gradients.
 */
export type EditorTextFill =
  | {
      type: "solid";
      color: string;
      alpha?: number;
      baseColor?: string;
      transforms?: EditorColorTransform[];
    }
  | {
      type: "gradient";
      stops: EditorGradientStop[];
      angle?: number;
    };

/** `w14:textOutline` — real stroke on glyphs, supersedes the legacy boolean `w:outline`. */
export interface EditorTextOutline {
  widthPt: number;
  color?: string;
  fill?: EditorTextFill;
}

/** `w14:shadow` — text shadow with blur, distance, direction, and color. */
export interface EditorTextShadow {
  color: string;
  alpha?: number;
  baseColor?: string;
  transforms?: EditorColorTransform[];
  blurPt: number;
  distPt: number;
  dirDeg: number;
}

/** `w14:glow` — glow halo radiating from glyphs. */
export interface EditorGlow {
  color: string;
  alpha?: number;
  baseColor?: string;
  transforms?: EditorColorTransform[];
  radiusPt: number;
}

/** `w14:reflection` — mirrored copy of glyphs fading below the baseline. */
export interface EditorReflection {
  blurPt: number;
  startAlpha: number;
  startPos: number;
  endAlpha: number;
  endPos: number;
  distPt: number;
}

export interface EditorTabStop {
  position: number; // in pt
  type: "left" | "center" | "right" | "decimal" | "bar" | "clear";
  leader?: "none" | "dot" | "hyphen" | "underscore" | "heavy" | "middleDot";
}

export interface EditorParagraphListStyle {
  kind: "bullet" | "ordered";
  level?: number;
  /** Imported OOXML `w:numId`; paragraphs sharing it use the same counters. */
  instanceId?: string;
  format?: NumberFormatToken;
  startAt?: number;
  /** Effective `w:lvlText` pattern, for example `%1.%2.`. */
  levelText?: string;
  /** `w:lvlText/@w:null`: the level renders a null character, not text. */
  nullText?: boolean;
  /** Effective formats for referenced levels in a multilevel label. */
  levelFormats?: NumberFormatToken[];
  /** `w:lvlJc`: alignment of the label inside its hanging-indent area. */
  alignment?: "left" | "center" | "right";
  /** `w:isLgl`: render referenced ordered levels with decimal digits. */
  legal?: boolean;
  /**
   * Separator between the list label and the paragraph text (`w:lvl/w:suff`).
   * OOXML default is "tab"; Word renders the label, then advances to the next
   * tab stop (or a space / nothing). Undefined is treated as "tab".
   */
  suffix?: "tab" | "space" | "nothing";
  /** Literal bullet character from `w:lvlText` (bullet lists only). */
  bulletGlyph?: string;
  /** Font family used to render the bullet glyph (e.g. "Symbol", "Wingdings"). */
  bulletFont?: string;
  /** Numbering-level `w:rPr` overrides for the rendered label. */
  labelStyle?: EditorTextStyle;
  /** `w:lvl/w:lvlPicBulletId` resolved through `w:numPicBullet` relationships. */
  bulletPicture?: EditorPictureBullet;
}

/** An imported picture bullet: the image payload lives in `document.assets`. */
export interface EditorPictureBullet {
  numPicBulletId: string;
  /** `asset:<id>` reference, or the source relationship id when unresolved. */
  src: string;
  widthPx?: number;
  heightPx?: number;
  altText?: string;
}

/**
 * Image crop, mapped from DrawingML `a:srcRect`. Values are fractions of the
 * source image (0..1), where OOXML's thousandths-of-a-percent (`100000` = 100%)
 * have already been normalized. Each side is the amount trimmed from that edge.
 */
export interface EditorImageCrop {
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

/**
 * DrawingML preset geometry used to clip a picture. `rawXml` keeps imported
 * geometries that the renderer does not understand lossless on export.
 */
export interface EditorImageCropShape {
  preset: string;
  adjustments?: Record<string, number>;
  rawXml?: string;
}

/** How the source image is fitted into the displayed crop frame. */
export type EditorImageCropFit = "fill" | "fit";

export type EditorImageFillMode = "stretch" | "tile";

/** `a:fillRect` inset rectangle fractions for a stretch/tile picture fill. */
export interface EditorImageFillRect {
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

/** `a:tile` fill pattern options normalized from DrawingML attributes. */
export interface EditorImageTile {
  offsetX?: number;
  offsetY?: number;
  scaleX?: number;
  scaleY?: number;
  flip?: "none" | "x" | "y" | "xy";
  alignment?: string;
}

/**
 * Preset dash patterns for an outline, mapped from DrawingML `a:prstDash/@val`.
 * The member names are the serialized OOXML tokens.
 */
export type EditorLineDash =
  | "solid"
  | "dot"
  | "sysDot"
  | "dash"
  | "sysDash"
  | "dashDot"
  | "lgDash"
  | "lgDashDot"
  | "lgDashDotDot";

/** DrawingML `a:ln/@cap`, normalized from `flat`/`rnd`/`sq`. */
export type EditorLineCap = "flat" | "round" | "square";

/** DrawingML line join from `a:round`, `a:bevel` or `a:miter`. */
export type EditorLineJoin = "miter" | "round" | "bevel";

/**
 * One `a:custDash/a:ds` stop. `dash` and `space` are multiples of the outline
 * width (OOXML stores them as 1000ths of a percent; 1 = 100% = one line width).
 */
export interface EditorLineDashStop {
  dash: number;
  space: number;
}

/** Outline styling shared by picture borders and editable shape outlines. */
export interface EditorOutlineLineStyle {
  /** `a:ln/@cap`. Absent ⇒ flat. */
  cap?: EditorLineCap;
  /** Join element (`a:round`/`a:bevel`/`a:miter`). Absent ⇒ renderer default. */
  join?: EditorLineJoin;
  /** `a:miter/@lim` as a multiple of the line width (8 = 800%). */
  miterLimit?: number;
  /** `a:ln/a:prstDash/@val`. Absent ⇒ solid. */
  dash?: EditorLineDash;
  /** `a:ln/a:custDash`; overrides `dash` when non-empty. */
  customDash?: EditorLineDashStop[];
}

/**
 * An image outline, mapped from `pic:spPr/a:ln`. Word centers the stroke on the
 * displayed box edge and reserves no layout space for it. An absent `border`
 * means no outline.
 */
export interface EditorImageBorder extends EditorOutlineLineStyle {
  /** `a:ln/a:solidFill/a:srgbClr` as `#RRGGBB`. */
  color: string;
  /** `a:ln/@w`, in points. Absent ⇒ 1pt. */
  widthPt?: number;
}

export interface EditorImageFloatingPosition {
  relativeFrom?: string;
  align?: string;
  offset?: number;
}

export interface EditorImageFloatingLayout {
  type: "floating";
  distT?: number;
  distB?: number;
  distL?: number;
  distR?: number;
  simplePos?: boolean;
  relativeHeight?: number;
  behindDoc?: boolean;
  locked?: boolean;
  layoutInCell?: boolean;
  allowOverlap?: boolean;
  positionH?: EditorImageFloatingPosition;
  positionV?: EditorImageFloatingPosition;
  wrap?: "none" | "square" | "tight" | "through" | "topAndBottom";
  /**
   * Which side(s) of a Square/Tight/Through wrapped object text flows on,
   * mapped from OOXML `<wp:wrapSquare|Tight|Through @wrapText>`. Absent (or
   * `bothSides`) wraps on both sides; `left`/`right` restrict flow to that
   * side only; `largest` flows text on the side with more room.
   */
  wrapText?: "bothSides" | "left" | "right" | "largest";
}

/** A point on the tight/through wrap contour, fractional (0..1) relative to the
 * image bounding box with origin at the top-left corner. */
export interface EditorWrapPolygonPoint {
  x: number;
  y: number;
}

/** `wp14:sizeRelH` / `wp14:sizeRelV` relative dimension. `pct` is in
 * thousandths of a percent (100000 = 100%), matching MS-ODRAWXML. */
export interface EditorDrawingRelativeSize {
  from:
    | "page"
    | "margin"
    | "leftMargin"
    | "rightMargin"
    | "topMargin"
    | "bottomMargin"
    | "insideMargin"
    | "outsideMargin";
  pct: number;
}

/** `a:prstTxWarp`: DrawingML WordArt text warp on a shape. */
export interface EditorTextWarp {
  preset: string;
  adjustments?: Record<string, number>;
}

export interface EditorImageRunData {
  src: string;
  width: number;
  height: number;
  /** Intrinsic source dimensions, when available. */
  intrinsicWidth?: number;
  intrinsicHeight?: number;
  alt?: string;
  /** Separate `wp:docPr/@title` when it differs from the description. */
  title?: string;
  linkedSrc?: string;
  /** Embedded image target was missing/unreadable; render a placeholder. */
  missing?: boolean;
  crop?: EditorImageCrop;
  cropFit?: EditorImageCropFit;
  cropShape?: EditorImageCropShape;
  fillMode?: EditorImageFillMode;
  /** `a:fillRect` insets (fractions of the picture frame). */
  fillRect?: EditorImageFillRect;
  /** `a:tile` offsets, scale, flip and alignment. */
  tile?: EditorImageTile;
  border?: EditorImageBorder;
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** Picture transparency (0..1), the inverse of opacity. Mirrors WordCraft's
   * `picture.transparency` and OOXML `<a:alphaModFix>` on the blip. */
  transparency?: number;
  floating?: EditorImageFloatingLayout;
  /** Tight/through wrap outline (fractional 0..1). Auto-traced from the image
   * alpha or round-tripped from OOXML <wp:wrapPolygon>. Absent ⇒ rectangular. */
  wrapPolygon?: EditorWrapPolygonPoint[];
  /** `wp:docPr/@hidden`: kept in the file but not laid out, drawn or hit-tested. */
  hidden?: boolean;
  /** `<adec:decorative val="1"/>` inside `wp:docPr`. */
  decorative?: boolean;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`), resolved target. */
  hyperlink?: string;
  /** Relative width (`wp14:sizeRelH`) overriding the absolute extent in layout. */
  relativeWidth?: EditorDrawingRelativeSize;
  /** Relative height (`wp14:sizeRelV`) overriding the absolute extent in layout. */
  relativeHeight?: EditorDrawingRelativeSize;
}

/** `\*` number-format switch for PAGE/NUMPAGES fields (WordCraft NUMBER_FORMATS). */
export type PageNumberFormat =
  "decimal" | "roman" | "ROMAN" | "alphabetic" | "ALPHABETIC" | "Ordinal";

/** Field types the editor can author/evaluate for display. */
export type EditorFieldType = "PAGE" | "NUMPAGES" | "DATE" | "REF" | "PAGEREF";

export interface EditorFieldData {
  type: EditorFieldType;
  /** Page-number `\*` format switch. Absent ⇒ decimal. */
  format?: PageNumberFormat;
  /** `\@` picture for DATE fields (e.g. "M/d/yyyy"). Absent ⇒ default. */
  dateFormat?: string;
  /**
   * Bookmark name a REF / PAGEREF cross-reference targets. The wordbookmark
   * name is the link/cross-reference target (e.g. `_Ref12345` or a user
   * bookmark). Absent for PAGE/NUMPAGES/DATE.
   */
  bookmark?: string;
}

/**
 * A preserved complex-field control character (`w:fldChar`). Carried on a
 * zero-length run so that fields the editor does not evaluate (REF, PAGEREF,
 * TOC, and unknown fields) round-trip 1:1. The instruction text between a
 * `begin` and `separate` is carried on sibling runs via
 * {@link EditorTextRun.fieldInstruction}. A field may span multiple paragraphs
 * (e.g. a TOC); document order reconstructs the structure on export.
 */
export interface EditorLegacyFormFieldData {
  /** `w:ffData/w:name`; legacy form fields are addressed by this name. */
  name: string;
  control: "text" | "checkBox" | "dropDown";
  /** Current cached value shown between `separate` and `end`. */
  value: string;
  enabled: boolean;
  calcOnExit: boolean;
  helpText?: string;
  statusText?: string;
  /** Preserved as opaque strings; never executed. */
  entryMacro?: string;
  exitMacro?: string;
  textInput?: {
    default?: string;
    format?: string;
    maxLength?: number;
    type?: string;
  };
  checkBox?: {
    checked: boolean;
    default: boolean;
    size?: number;
    sizeAuto?: boolean;
  };
  ddList?: { defaultResult?: string; listEntries: readonly string[] };
}

export interface EditorFieldChar {
  kind: "begin" | "separate" | "end";
  /** `w:fldChar/@w:fldLock`. */
  fieldLock?: boolean;
  /** `w:fldChar/@w:dirty`. */
  dirty?: boolean;
  /** `w:ffData` on a legacy FORMTEXT/FORMCHECKBOX/FORMDROPDOWN field. */
  formField?: EditorLegacyFormFieldData;
}

export interface EditorFootnoteReferenceData {
  footnoteId: string;
  customMark?: string;
}

export interface EditorEndnoteReferenceData {
  endnoteId: string;
  customMark?: string;
}

export interface EditorRevision {
  id: string;
  type: "insert" | "delete";
  author: string;
  date: number;
  /** Word move containers reuse insertion/deletion semantics plus source/target identity. */
  move?: "from" | "to";
}

/** Zero-length w:moveFrom/ToRangeStart/End marker retained in inline order. */
export interface EditorMoveRangeMarker {
  move: "from" | "to";
  edge: "start" | "end";
  id: string;
  name?: string;
  author?: string;
  date?: number;
  columnFirst?: number;
  columnLast?: number;
  displacedByCustomXml?: string;
}

export interface EditorRevisionMetadata {
  id: string;
  author: string;
  date: number;
}

/** Previous paragraph numbering cache from `w:numberingChange`. */
export interface EditorNumberingRevision extends EditorRevisionMetadata {
  original?: string;
}

export interface EditorStructuralRevision extends EditorRevisionMetadata {
  type: "insert" | "delete" | "merge";
  previous?: {
    colSpan?: number;
    rowSpan?: number;
    vMerge?: "restart" | "continue";
  };
}

export interface EditorPropertyRevision<T> extends EditorRevisionMetadata {
  type: "property" | "grid";
  previous: T;
}

export interface EditorAsset {
  id: string;
  url: string;
}

export const EDITOR_ASSET_REF_PREFIX = "asset:";

export type EditorFootnoteNumberFormat =
  | "decimal"
  | "lowerRoman"
  | "upperRoman"
  | "lowerLetter"
  | "upperLetter"
  | "symbol";

export type EditorFootnoteRestart = "continuous" | "eachSection" | "eachPage";

/**
 * A DOCX width-like value.
 * - number: points, serialized as w:type="dxa"
 * - "NN%": percentage, serialized as w:type="pct"
 * - "auto": serialized as w:type="auto" w:w="0"
 */
export type EditorDocxWidthValue = number | string;

export type EditorTableLayout = "fixed" | "autofit";
export type EditorTableRowHeightRule = "auto" | "exact" | "atLeast";
