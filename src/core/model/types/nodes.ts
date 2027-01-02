import type { EditorDocxOpaqueObject } from "./docxSourcePackage.js";
/**
 * Document node graph: runs, paragraphs, tables, rows, cells and the union of
 * block-level nodes used everywhere the editor walks the document tree.
 */
import type {
  EditorDocxWidthValue,
  EditorEndnoteReferenceData,
  EditorFieldChar,
  EditorFieldData,
  EditorFootnoteReferenceData,
  EditorGradientStop,
  EditorImageFillMode,
  EditorImageFillRect,
  EditorImageFloatingLayout,
  EditorImageRunData,
  EditorImageTile,
  EditorLineCap,
  EditorLineDash,
  EditorLineDashStop,
  EditorLineJoin,
  EditorRubyData,
  EditorMoveRangeMarker,
  EditorParagraphListStyle,
  EditorNumberingRevision,
  EditorRevision,
  EditorPropertyRevision,
  EditorStructuralRevision,
  EditorTableRowHeightRule,
} from "./primitives.js";
import type { EditorMathExpression } from "./math.js";
import type {
  EditorDrawingRelativeSize,
  EditorTextWarp,
} from "./primitives.js";
import type { EditorNativeChartData } from "./nativeChart.js";
import type { EditorNativeSmartArtData } from "./nativeSmartArt.js";
import type {
  EditorParagraphStyle,
  EditorTableCellStyle,
  EditorTableStyle,
  EditorTableConditionalFlags,
  EditorTextStyle,
} from "./styles.js";

/** DrawingML shape outer shadow (`a:effectLst/a:outerShdw`). */
export interface EditorShapeOuterShadow {
  color: string;
  alpha?: number;
  blurPt: number;
  distPt: number;
  dirDeg: number;
}

/** DrawingML shape glow (`a:effectLst/a:glow`). */
export interface EditorShapeGlow {
  color: string;
  alpha?: number;
  radiusPt: number;
}

/** DrawingML soft edge (`a:effectLst/a:softEdge`). */
export interface EditorShapeSoftEdge {
  radiusPt: number;
}

export interface EditorShapeEffects {
  outerShadow?: EditorShapeOuterShadow;
  glow?: EditorShapeGlow;
  softEdge?: EditorShapeSoftEdge;
}

export interface EditorFreeformPathPoint {
  x: number;
  y: number;
}

export interface EditorFreeformPath {
  points: EditorFreeformPathPoint[];
  closed?: boolean;
  /** False for `a:path fill="none"` or open strokes. */
  fill?: boolean;
}

export interface EditorFreeformInk {
  tool: "pen" | "pencil" | "highlighter";
  order?: number;
}

/** DrawingML custom geometry (`a:custGeom`) or a freehand ink stroke. */
export interface EditorShapeFreeform {
  /** Coordinate space of the points; defaults to the shape frame size. */
  width?: number;
  height?: number;
  paths: EditorFreeformPath[];
  ink?: EditorFreeformInk;
}

/**
 * Geometry/appearance of a text box shape (`wps:spPr`). All values are
 * optional; an unset field means "inherit Word's default / leave as-is".
 */
export interface EditorLineArrowhead {
  type:
    | "none"
    | "triangle"
    | "stealth"
    | "diamond"
    | "oval"
    | "arrow"
    | "openArrow";
  width?: "sm" | "med" | "lg";
  length?: "sm" | "med" | "lg";
}

export interface EditorConnectorEndpoint {
  shapeId: string;
  siteIndex: number;
}

export type EditorShapeFill =
  | {
      type: "gradient";
      stops: EditorGradientStop[];
      angle?: number;
      scaled?: boolean;
    }
  | {
      type: "pattern";
      preset: string;
      fgColor: string;
      bgColor?: string;
    }
  | {
      type: "picture";
      src: string;
      linkedSrc?: string;
      fillMode?: EditorImageFillMode;
      fillRect?: EditorImageFillRect;
      tile?: EditorImageTile;
    };

export interface EditorTextBoxShape {
  /** `a:prstGeom/@prst` preset geometry, e.g. "rect". */
  preset?: string;
  /** Non-solid fill (`a:gradFill`, `a:pattFill` or `a:blipFill`). */
  fillStyle?: EditorShapeFill;
  /** `a:prstGeom/a:avLst` adjustment values, keyed by `a:gd/@name`. */
  adjustments?: Record<string, number>;
  /** Original `wps:style` reference element preserved for round-trip. */
  styleXml?: string;
  /** Line/connector start arrowhead (`a:ln/a:headEnd`). */
  headEnd?: EditorLineArrowhead;
  /** Line/connector end arrowhead (`a:ln/a:tailEnd`). */
  tailEnd?: EditorLineArrowhead;
  /** Connector attachment references (`wps:cNvCnPr`). */
  connector?: {
    start?: EditorConnectorEndpoint;
    end?: EditorConnectorEndpoint;
  };
  /** Solid fill color (`a:solidFill/a:srgbClr`) as `#RRGGBB`. */
  fill?: string;
  /** Outline color (`a:ln/a:solidFill/a:srgbClr`) as `#RRGGBB`. */
  borderColor?: string;
  /** Outline width in points (`a:ln/@w`, originally EMU). */
  borderWidthPt?: number;
  /** `a:ln/@cap`, normalized from `flat`/`rnd`/`sq`. */
  borderCap?: EditorLineCap;
  /** Outline join (`a:round`/`a:bevel`/`a:miter`). */
  borderJoin?: EditorLineJoin;
  /** `a:miter/@lim` as a multiple of the line width. */
  borderMiterLimit?: number;
  /** `a:ln/a:prstDash/@val`. */
  borderDash?: EditorLineDash;
  /** `a:ln/a:custDash`; overrides `borderDash` when non-empty. */
  borderCustomDash?: EditorLineDashStop[];
  /** `a:effectLst` shape effects (outer shadow, glow, soft edge). */
  effects?: EditorShapeEffects;
  /** `a:custGeom` custom paths, or freehand ink represented as a freeform. */
  freeform?: EditorShapeFreeform;
}

/**
 * Text body properties of a text box (`wps:bodyPr`): internal padding (insets),
 * vertical anchoring and wrap behaviour.
 */
export interface EditorTextBoxBody {
  /** Internal insets in px (`@lIns/@tIns/@rIns/@bIns`, originally EMU). */
  paddingLeft?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  /** `@anchor`: vertical anchor of the text (t/ctr/b). */
  anchor?: string;
  /** `@wrap`: text wrap mode inside the box (e.g. "square"). */
  wrap?: string;
  /** True when `a:spAutoFit` is present (auto-resize box to text). */
  autoFit?: boolean;
  /** `@vert`: text flow direction inside the box (DrawingML vertical text). */
  vert?: "horz" | "vert" | "vert270" | "wordArtVert" | null;
}

/** One child of a WordprocessingGroup (`wpg:wgp` / `wpg:grpSp`). */
export interface EditorShapeGroupChild {
  /** Child frame offset in the parent group's child coordinate space (px). */
  offsetX: number;
  offsetY: number;
  /** Child shape/text box or nested group. */
  data: EditorTextBoxData;
}

/** WordprocessingGroup transform and children (`wpg:grpSpPr`). */
export interface EditorShapeGroup {
  /** Group child coordinate space origin (`a:chOff`, px). */
  childOffsetX: number;
  childOffsetY: number;
  /** Group child coordinate space extent (`a:chExt`, px). */
  childExtentX: number;
  childExtentY: number;
  flipH?: boolean;
  flipV?: boolean;
  children: EditorShapeGroupChild[];
  /** Canvas style when this group is a drawing canvas (`wpc:wpc` / `lc:lockedCanvas`). */
  canvas?: EditorShapeCanvasStyle;
}

/** Drawing canvas style (`wpc:bg` fill + `wpc:whole/a:ln` outline). */
export interface EditorShapeCanvasStyle {
  /** Solid fill color (`a:solidFill/a:srgbClr`) as `#RRGGBB`. */
  fill?: string;
  /** Non-solid fill (`a:gradFill`, `a:pattFill` or `a:blipFill`). */
  fillStyle?: EditorShapeFill;
  /** Outline color (`a:ln/a:solidFill/a:srgbClr`) as `#RRGGBB`. */
  stroke?: string;
  /** Outline width in points (`a:ln/@w`, originally EMU), clamped 0–100. */
  strokeWidthPt?: number;
}

/**
 * A Word text box (`w:drawing` containing a `wps:wsp` WordprocessingShape with
 * `wps:txbx/w:txbxContent`). Modeled as inline run content (analogous to
 * `EditorImageRunData`): the owning run's text is the object replacement
 * character `\uFFFC`. The text box's own content is a list of block nodes.
 */
export interface EditorTextBoxData {
  /** Box width in px (`wp:extent/@cx`, originally EMU). */
  width: number;
  /** Box height in px (`wp:extent/@cy`, originally EMU). */
  height: number;
  /** Block content of `w:txbxContent` (paragraphs and/or tables). */
  blocks: EditorBlockNode[];
  /** A linked story lives in sequence zero. Later boxes carry only a reference. */
  link?: { readonly id: number; readonly sequence: number };
  /** Floating/anchor layout when the drawing is a `wp:anchor`. */
  floating?: EditorImageFloatingLayout;
  /** Shape rotation in degrees (`wps:spPr/a:xfrm/@rot`, originally 1/60000°). */
  rotation?: number;
  /** `wp:docPr/@name`. */
  name?: string;
  /** `wp:docPr/@descr` or `@title`. */
  alt?: string;
  /** Separate `wp:docPr/@title` when it differs from the description. */
  title?: string;
  shape?: EditorTextBoxShape;
  body?: EditorTextBoxBody;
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
  /** `a:prstTxWarp` inside `wps:bodyPr`. */
  textWarp?: EditorTextWarp;
  /** WordprocessingGroup children (`wpg:wgp` / `wpg:grpSp`) when this object is a group. */
  group?: EditorShapeGroup;
}

/**
 * Fields shared by every run kind. `text` is always present (inline objects use
 * the object-replacement character `￼`); `revision` can decorate a run of
 * any kind (insert/delete tracking).
 */
export interface EditorRunBase {
  id: string;
  text: string;
  styles?: EditorTextStyle;
  /** `w:separator` / `w:continuationSeparator` marker inside a note separator story. */
  noteSeparator?: "separator" | "continuationSeparator";
  revision?: EditorRevision;
  /** Zero-length move range boundary retained for lossless tracked-move round-trip. */
  revisionRangeMarker?: EditorMoveRangeMarker;
  /** Enclosing `w:dir` / `w:bdo` directional wrapper. */
  directionWrapper?: { kind: "dir" | "bdo"; val: "ltr" | "rtl" };
  /** Enclosing inline w:sdt wrappers, outermost first. */
  sdtWrappers?: EditorSdtBlockWrapper[];
  /** Enclosing `w:customXml` wrappers, outermost first (OX-012 slice C). */
  customXmlWrappers?: EditorCustomXmlWrapper[];
}

/**
 * A run of text, optionally carrying one inline object. Discriminated by `kind`
 * so adding a new inline object forces every dispatch site to handle it (a
 * missing branch is a compile error) and invalid combinations (e.g. `image` +
 * `textBox`) are unrepresentable (O1). The `kind` values mirror {@link RunKind}.
 */
/** Original XML plus conservative flow-placeholder dimensions. */
export interface EditorOpaqueRunData {
  objectKind: EditorDocxOpaqueObject["kind"];
  fragmentXml: string;
  signature: string;
  relationshipIds: string[];
  width: number;
  height: number;
  placement?: "inline" | "anchor";
}

/**
 * A VML horizontal rule (`w:pict` > `v:rect` with `o:hr="t"`, Word's Insert >
 * Horizontal Line). It takes a whole line and draws across a percentage of it
 * (`o:hrpct`, tenths of a percent) or its own width when the percentage is 0.
 */
export interface EditorHorizontalRuleRunData {
  /** Own width in px when `widthPercent` is 0. */
  width: number;
  /** Rule box height in px. */
  height: number;
  /** Percentage of the line width (0..100); 0 uses `width`. */
  widthPercent: number;
  align: "left" | "center" | "right";
  /** VML `o:hrstd`. */
  standard?: boolean;
  /** VML `o:hrnoshade`. */
  noShade?: boolean;
  /** Fill color; absent when VML `filled="f"`. */
  color?: string;
  /** Fill opacity from `v:fill/@opacity` (0..1). */
  opacity?: number;
  /** VML stroke color and width in points, when the rect is stroked. */
  strokeColor?: string;
  strokeWidth?: number;
}

/**
 * A VML signature line (`w:pict` > `v:shape` with `o:signatureline`). The
 * visible box is either Word's stored preview image (`v:imagedata`) or a
 * deterministic placeholder line. Signing itself stays outside the editor;
 * the full Office signature-line metadata is retained for round-trip.
 */
export interface EditorSignatureLinePreview {
  /** Resolved embedded preview image (`asset:<id>` or data URL). */
  src?: string;
  /** External preview target when the VML relationship is linked. */
  linkedSrc?: string;
}

export interface EditorSignatureLineRunData {
  /** `o:signatureline/@id` GUID. */
  id?: string;
  /** `o:signatureline/@provid` GUID. */
  providerId: string;
  /** `o:suggestedsigner`. */
  suggestedSigner?: string;
  /** `o:suggestedsigner2` (suggested signer title). */
  suggestedSignerTitle?: string;
  /** `o:suggestedsigneremail`. */
  suggestedSignerEmail?: string;
  /** `o:signinginstructions`. */
  signingInstructions?: string;
  /** `o:signinginstructionsset`. */
  signingInstructionsSet?: boolean;
  /** `o:allowcomments`. */
  allowComments?: boolean;
  /** `o:showsigndate`. */
  showSignDate?: boolean;
  /** `o:addlxml`. */
  additionalXml?: string;
  /** `o:sigprovurl`. */
  signatureProviderUrl?: string;
  /** `v:shape/@alt` accessibility description. */
  alt?: string;
  /** Displayed box dimensions in px. */
  width: number;
  height: number;
  /** Preview image from `v:imagedata`, when present and resolvable. */
  preview?: EditorSignatureLinePreview;
  /** VML style rotation in degrees. */
  rotation?: number;
  /** Floating layout when the VML shape is absolutely positioned. */
  floating?: EditorImageFloatingLayout;
}

export type EditorTextRun =
  | (EditorRunBase & { kind: "opaque"; opaque: EditorOpaqueRunData })
  | (EditorRunBase & {
      kind: "horizontalRule";
      horizontalRule: EditorHorizontalRuleRunData;
    })
  | (EditorRunBase & {
      kind: "signatureLine";
      signatureLine: EditorSignatureLineRunData;
    })
  | (EditorRunBase & { kind: "text" })
  | (EditorRunBase & { kind: "image"; image: EditorImageRunData })
  | (EditorRunBase & { kind: "textBox"; textBox: EditorTextBoxData })
  | (EditorRunBase & {
      kind: "nativeChart";
      nativeChart: EditorNativeChartData;
    })
  | (EditorRunBase & {
      kind: "nativeSmartArt";
      nativeSmartArt: EditorNativeSmartArtData;
    })
  | (EditorRunBase & { kind: "field"; field: EditorFieldData })
  /**
   * Preserved complex-field control char (`w:fldChar`). Zero-length marker run;
   * see {@link EditorFieldChar}.
   */
  | (EditorRunBase & { kind: "fieldChar"; fieldChar: EditorFieldChar })
  /** Preserved field instruction text (`w:instrText`). Zero-length marker run. */
  | (EditorRunBase & { kind: "fieldInstruction"; fieldInstruction: string })
  /**
   * Inline marker of a footnote whose body lives in
   * `EditorDocument.footnotes.items[footnoteReference.footnoteId]`.
   */
  | (EditorRunBase & {
      kind: "footnoteReference";
      footnoteReference: EditorFootnoteReferenceData;
    })
  /**
   * Inline marker of an endnote whose body lives in
   * `EditorDocument.endnotes.items[endnoteReference.endnoteId]`.
   */
  | (EditorRunBase & {
      kind: "endnoteReference";
      endnoteReference: EditorEndnoteReferenceData;
    })
  /**
   * Round-trip metadata for `w:sym` — a glyph from a named font. `font` is the
   * `w:font` attribute value; `char` is the 4-digit hex `w:char` value. The
   * character is also stored in `text` so the canvas can render it.
   */
  | (EditorRunBase & { kind: "sym"; sym: { font: string; char: string } })
  | (EditorRunBase & { kind: "ruby"; ruby: EditorRubyData })
  | (EditorRunBase & { kind: "math"; math: EditorMathExpression });

/**
 * A drop cap (Word's `w:framePr/@dropCap`): a large initial letter sunk into
 * the first lines of the paragraph, with body text wrapping around it. In OOXML
 * the cap lives in a separate preceding frame paragraph; we attach it to the
 * wrapping paragraph so the per-paragraph layout owns its own exclusion + glyph.
 */
export interface EditorDropCap {
  /** Cap letter(s), e.g. "L". */
  text: string;
  /** `w:framePr/@lines` — number of body lines the cap spans (default 3). */
  lines: number;
  /** `w:framePr/@dropCap`: "drop" (in text) or "margin" (in the left margin). */
  type: "drop" | "margin";
  /** Cap run style: fontSize (`w:sz`), font, color, baselineShift (`w:position`). */
  style?: EditorTextStyle;
}

/**
 * A block-level structured document tag (`w:sdt`, a content control) enclosing
 * one or more blocks, preserved for round-trip. Its content is unwrapped into the
 * normal block flow (so it still renders and edits); this carries the wrapper's
 * properties so export can re-wrap. `groupId` ties together the consecutive blocks
 * that came from the same `w:sdt`; the array on a block lists its enclosing
 * wrappers outermost-first (nested content controls).
 *
 * Recognized `w:sdtPr` children are parsed into the typed `sdtPr` object so the
 * editor can read the control's alias/tag/id/lock/subtype/etc. Unknown children
 * (extension namespaces, future-schema elements) are preserved verbatim in
 * `sdtPr.unknownXml` so export re-emits them byte-for-byte. Likewise `sdtEndPr`
 * is preserved as raw XML; structured-document end properties rarely carry
 * editor-meaningful data beyond run formatting that the content already supplies.
 */
/**
 * Typed block/inline `w:customXml` smart-tag wrapper. Word stores the binding
 * identity in `w:uri`/`w:element` and optional `w:customXmlPr` placeholder and
 * attributes. Unrecognized attributes and property children are kept verbatim
 * so an extended schema round-trips without loss.
 */
export interface EditorCustomXmlWrapper {
  groupId: string;
  uri?: string;
  element?: string;
  /** `<w:customXmlPr>` children serialized in schema order. */
  customXmlPrXml?: string;
  /** Attributes on `w:customXml` that are not `w:uri`/`w:element`/namespaces. */
  unknownAttributesXml?: string;
}

export interface EditorSdtBlockWrapper {
  groupId: string;
  /** Parsed `<w:sdtPr>` properties (alias, tag, id, lock, subtype, etc.). */
  sdtPr: EditorSdtPr;
  /** Raw `<w:sdtEndPr>…</w:sdtEndPr>` XML, when present. */
  sdtEndPrXml?: string;
}

/**
 * Recognized `<w:sdtPr>` children. Every field is optional; a property is only
 * present if the matching element was in the source markup. Property order in
 * OOXML is significant (CT_SdtPr schema sequence: `rPr`, `alias`, `tag`, `id`,
 * `lock`, `placeholder`, `dataBinding`,
 * `temporary`, `equation`/`citation`/`bibliography`/`group`/`picture`/`text`/
 * `richText`/`comboBox`/`dropDownList`/`date`/`repeatingSection`/
 * `repeatingSectionItem`, extension elements). The exporter emits them in this
 * sequence to keep documents schema-valid.
 */
export interface EditorSdtPr {
  /** `<w:alias w:val="…"/>` — friendly display name. */
  alias?: string;
  /** `<w:tag w:val="…"/>` — programmatic tag for template automation. */
  tag?: string;
  /** `<w:id w:val="…"/>` — stable content-control id (stored as a string for fidelity). */
  id?: string;
  /** `<w:lock w:val="…"/>` — sdtLocked/contentLocked/sdtContentLocked combinations. */
  lock?: string;
  /**
   * `<w:appearance w:val="…"/>` — boundingBox|tags|hidden. Editor-UI hint, not layout.
   */
  appearance?: "boundingBox" | "tags" | "hidden" | string;
  /** `<w:showingPlcHdr w:val="…"/>` — true when the control currently shows its placeholder text. */
  showingPlcHdr?: boolean;
  /** `<w:temporary w:val="…"/>` — remove the control after the first edit. */
  temporary?: boolean;
  /** `<w:color w:val="…"/>` — UI color of the content-control chrome. */
  color?: string;
  /** `<w:placeholder><w:docPart w:val="…"/></w:placeholder>` — glossary entry name. */
  placeholderDocPart?: string;
  /** `<w:dataBinding>` — custom-XML store binding. */
  dataBinding?: EditorSdtDataBinding;
  /** Recognized content-control subtype element (`<w:text>`, `<w:dropDownList>`, …). */
  subtype?: EditorSdtSubtype;
  /** Original typed subtype XML used to retain unmodeled attributes and children. */
  subtypeSourceXml?: string;
  /**
   * Serialized XML of every `w:sdtPr` child the parser did not recognize, in
   * document order, so a future-proof round-trip re-emits extension/future-schema
   * elements (e.g. `w15:storeItem`, `w14:*` extension attributes) without loss.
   */
  unknownXml?: string;
}

/** Recognized content-control subtypes (the single typed child of `w:sdtPr`). */
export type EditorSdtSubtype =
  | { kind: "text"; multiline?: boolean }
  | { kind: "richText" }
  | {
      kind: "buildingBlock";
      /** `w:docPartList` gallery control rather than a placed `w:docPartObj`. */
      list?: boolean;
      /** `w:docPartGallery/@w:val` (for example `docParts` or `autoTxt`). */
      gallery?: string;
      /** `w:docPartCategory/@w:val`. */
      category?: string;
      /** `w:docPartUnique`. */
      unique?: boolean;
    }
  | { kind: "picture" }
  | { kind: "group" }
  | { kind: "equation" }
  | { kind: "citation" }
  | { kind: "bibliography" }
  | {
      kind: "comboBox";
      /** Display/value pairs from `<w:listItem>` children. */
      listItems?: EditorSdtListItem[];
      /** `<w:lastSelectedValue w:val="…"/>` if a value was chosen on last save. */
      lastSelectedValue?: string;
    }
  | {
      kind: "dropDownList";
      listItems?: EditorSdtListItem[];
      lastSelectedValue?: string;
    }
  | {
      kind: "date";
      /** `<w:date w:fullDate="…"/>` — the chosen date-time (ISO 8601). */
      fullDate?: string;
      /** `<w:dateFormat w:val="…"/>` — display format string (e.g. `M/d/yyyy`). */
      dateFormat?: string;
      /** `<w:lid w:val="…"/>` — locale id for calendar formatting. */
      lid?: string;
      /** `<w:calendar w:val="…"/>` — gregorian|gregorianUs|gregorianUsFrench|… */
      calendar?: string;
      /** `<w:storeMappedDataAs w:val="…"/>` — storage format for data binding. */
      storeMappedDataAs?: string;
    }
  | {
      kind: "checkbox";
      /** `<w14:checked w14:val="…"/>` — current boolean state (default false). */
      checked?: boolean;
      /** `<w14:checkedState w14:font="…" w14:char="…"/>` — checked-glyph spec. */
      checkedStateFont?: string;
      checkedStateChar?: string;
      /** `<w14:uncheckedState w14:font="…" w14:char="…"/>` — unchecked-glyph spec. */
      uncheckedStateFont?: string;
      uncheckedStateChar?: string;
    }
  | { kind: "repeatingSection" }
  | { kind: "repeatingSectionItem" };

/** Single item in a `<w:comboBox>` or `<w:dropDownList>`. */
export interface EditorSdtListItem {
  /** `<w:listItem w:displayText="…"/>` — what the user sees. */
  displayText?: string;
  /** `<w:listItem w:value="…"/>` — the stored value. */
  value?: string;
}

/** `<w:dataBinding>` — XPath binding into a custom-XML storage part. */
export interface EditorSdtDataBinding {
  /** Source XML containing binding extension metadata, when present. */
  sourceXml?: string;
  /** `<w:prefixMappings w:val="…"/>` — namespace prefixes for the XPath. */
  prefixMappings?: string;
  /** `<w:xpath w:val="…"/>` — the XPath expression selecting the bound node. */
  xpath?: string;
  /** `<w:storeItemID w:val="…"/>` — id of the `customXml/itemN.xml` part. */
  storeItemID?: string;
}

export interface EditorParagraphMark {
  /** Formatting of the paragraph mark (`w:pPr/w:rPr`). */
  style?: EditorTextStyle;
  /** Tracked paragraph break change (`w:ins`/`w:del`/`w:moveFrom`/`w:moveTo` inside the mark rPr). */
  revision?: EditorRevision;
}

export interface EditorParagraphNode {
  id: string;
  type: "paragraph";
  runs: EditorTextRun[];
  /** Paragraph mark formatting and tracked break revision (`w:pPr/w:rPr`). */
  mark?: EditorParagraphMark;
  /** Layout-only cell slice with more text in the next table segment. */
  continuesInNextSegment?: true;
  /** A cell slice starting inside a paragraph on a previous page. */
  continuesFromPreviousSegment?: true;
  style?: EditorParagraphStyle;
  list?: EditorParagraphListStyle;
  /** Tracked previous numbering metadata from `w:numPr/w:numberingChange`. */
  numberingRevision?: EditorNumberingRevision;
  /** Drop cap that body text in this paragraph wraps around, when present. */
  dropCap?: EditorDropCap;
  /** Enclosing block-level `w:sdt` content controls, preserved for round-trip. */
  sdtWrappers?: EditorSdtBlockWrapper[];
  /** Enclosing `w:customXml` wrappers, outermost first (OX-012 slice C). */
  customXmlWrappers?: EditorCustomXmlWrapper[];
}

export interface EditorTableCellNode {
  id: string;
  /** Ordered block story inside the cell; Word permits paragraphs and tables. */
  blocks: EditorBlockNode[];
  colSpan?: number;
  rowSpan?: number;
  vMerge?: "restart" | "continue";
  style?: EditorTableCellStyle;
  conditionalStyle?: EditorTableConditionalFlags;
  /** Exact pre-change cell grid retained while a tracked merge/split is pending. */
  mergeRevisionState?: EditorTableMergeRevisionState;
  /** Extension attributes (e.g. `w14:paraId`) preserved for round-trip. */
  extAttributes?: Record<string, string>;
}

export interface EditorTableMergeRevisionState {
  revisionId: string;
  orientation: "horizontal" | "vertical";
  /** Number of cells occupying the changed horizontal range in current markup. */
  currentCellCount: number;
  previousCells: EditorTableCellNode[];
}

export interface EditorTableRowStyle {
  isHeader?: boolean;
  height?: number | string;
  heightRule?: EditorTableRowHeightRule;
  gridBefore?: number;
  gridAfter?: number;
  widthBefore?: EditorDocxWidthValue;
  widthAfter?: EditorDocxWidthValue;
  /** `w:jc` in `w:trPr`: horizontal alignment of the row within the table width. */
  align?: "left" | "center" | "right";
  /** `w:cantSplit`: keep this row together during pagination. */
  cantSplit?: boolean;
  /** `w:hidden`: do not display this row in normal view. */
  hidden?: boolean;
  /** Row-level cell spacing override (`w:trPr/w:tblCellSpacing`). */
  cellSpacing?: EditorDocxWidthValue;
  /** Structural row `w:ins`/`w:del` revision. */
  revision?: EditorStructuralRevision;
  /** Previous row properties from `w:trPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorTableRowStyle>;
}

export interface EditorTableRowNode {
  id: string;
  cells: EditorTableCellNode[];
  isHeader?: boolean;
  style?: EditorTableRowStyle;
  conditionalStyle?: EditorTableConditionalFlags;
  /**
   * `w:tblPrEx` — per-row table property exceptions. These override the table's
   * own properties (borders, cell margins, cell spacing, indent, width, layout,
   * alignment) for the cells in this row. Applied during cell formatting
   * resolution and re-serialized before `w:trPr` on export.
   */
  propertyExceptions?: EditorTableStyle;
  /** Semantic previous row table-property exceptions from `w:tblPrExChange`. */
  propertyExceptionsRevision?: EditorPropertyRevision<EditorTableStyle>;
  /** Exact imported `<w:tblPrExChange ...>` retained as a preservation fallback. */
  tblPrExChangeXml?: string;
  /** Extension attributes (e.g. `w14:paraId`, `w15:*`) preserved for round-trip. */
  extAttributes?: Record<string, string>;
}

export interface EditorTableNode {
  id: string;
  type: "table";
  rows: EditorTableRowNode[];
  /** Layout-only source coordinates for a paginated table, including repeated headers. */
  segmentRows?: { sourceIndices: number[]; sourceTable: EditorTableNode };
  gridCols?: number[];
  style?: EditorTableStyle;
  /** Preservation-only `w:tblGridChange` XML. */
  gridRevision?: EditorPropertyRevision<number[]>;
  /** Enclosing block-level `w:sdt` content controls, preserved for round-trip. */
  sdtWrappers?: EditorSdtBlockWrapper[];
  /** Enclosing `w:customXml` wrappers, outermost first (OX-012 slice C). */
  customXmlWrappers?: EditorCustomXmlWrapper[];
}

export type EditorBlockNode = EditorParagraphNode | EditorTableNode;
