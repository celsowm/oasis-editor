/**
 * Document-level data: sectioning, page settings, footnotes and the asset
 * registry. The layout model (EditorLayout*) lives in a sibling file so
 * importers and editors can depend on data without pulling rendering types.
 */
import type {
  EditorAsset,
  EditorFootnoteNumberFormat,
  EditorFootnoteRestart,
  EditorLatentStyles,
  EditorPropertyRevision,
} from "./primitives.js";
import type { EditorBlockNode, EditorShapeEffects } from "./nodes.js";
import type { EditorFootnote } from "./documentFootnotes.js";
import type { EditorEndnote } from "./documentEndnotes.js";
import type { EditorBookmarks } from "./documentBookmarks.js";
import type { EditorPermissionRanges } from "./documentPermissionRanges.js";
import type { EditorBibliographySources } from "./bibliographySources.js";
import type {
  CommentMetadataParts,
  EditorComments,
} from "./documentComments.js";
import type { EditorReviewActivity } from "./documentReviewActivity.js";
import type { EditorNamedStyle } from "./styles.js";
import type { EditorDocxSourcePackage } from "./docxSourcePackage.js";
import type { SmartArtSourceTextIntent } from "./nativeSmartArt.js";
import type {
  EditorNativeChartDataDraft,
  NativeChartAnchorPlacement,
} from "./nativeChart.js";

export interface EditorPageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
  header: number;
  footer: number;
  gutter: number;
}

/**
 * Newspaper-style multi-column section layout (`w:cols`). Absent for ordinary
 * single-column documents.
 */
export interface EditorColumnsSettings {
  /** `w:num` — number of columns (only meaningful when > 1). */
  count: number;
  /** `w:space` — uniform gap between columns, in px. */
  space: number;
  /** `w:sep` — draw a vertical rule between columns. */
  separator?: boolean;
  /** `w:equalWidth` — defaults to true. */
  equalWidth?: boolean;
  /** Explicit per-column widths/spacing (`<w:col>`); only when unequal. */
  columns?: { width: number; space: number }[];
}

export interface EditorPageSettings {
  width: number;
  height: number;
  orientation?: "portrait" | "landscape";
  margins: EditorPageMargins;
  columns?: EditorColumnsSettings;
  /** Section-level right-to-left direction (`w:bidi`): columns run right to left. */
  bidi?: boolean;
}

/** Document-wide visual design selected from the Design ribbon. */
export interface EditorDocumentDesign {
  themeId?: "oasis" | "office" | "facet" | "integral" | "ion" | "retrospect";
  colorSchemeId?: string;
  fontSchemeId?: string;
  paragraphSpacingId?: "compact" | "tight" | "open" | "relaxed";
  effectsId?: string;
  /** Concrete OOXML theme data used to rebuild theme1.xml. */
  themeData?: EditorThemeData;
  pageColor?: string | null;
  /** `v:background/v:fill`: picture or texture page background over pageColor. */
  pageBackgroundPicture?: EditorPageBackgroundPicture | null;
  watermark?: EditorWatermark | null;
}

export interface EditorThemeData {
  name?: string;
  colors?: Record<string, string>;
  fonts?: {
    major?: Record<string, string>;
    minor?: Record<string, string>;
  };
  /** Theme format/effect markup retained for features not rendered by Oasis. */
  effectsXml?: string;
  /** Parsed `a:fmtScheme/a:effectStyleLst` entries. */
  effectStyles?: EditorShapeEffects[];
  /** Original theme XML, used until the user explicitly changes theme data. */
  sourceXml?: string;
}

export interface EditorPageBackgroundPicture {
  src: string;
  /** `v:fill/@type="tile"` tiles the image; otherwise it stretches to the page. */
  fillMode?: "tile" | "stretch";
  /** `o:title` texture name retained for round-trip. */
  title?: string;
}

export interface EditorWatermark {
  kind: "text" | "image";
  text?: string;
  src?: string;
  color?: string;
  opacity?: number;
  rotation?: number;
  scale?: number;
  fontFamily?: string;
  /** Text size in typographic points. */
  fontSize?: number;
}

export interface EditorPageBorderEdge {
  style: "single" | "double" | "dashed" | "dotted";
  color: string;
  /** Border stroke width in typographic points. */
  width: number;
  /** Distance from the page or text edge in typographic points. */
  distance?: number;
  /** Original `w:val` when an artistic/other border style maps to `style`. */
  sourceStyle?: string;
}

export interface EditorPageBorderEdges {
  top?: EditorPageBorderEdge;
  right?: EditorPageBorderEdge;
  bottom?: EditorPageBorderEdge;
  left?: EditorPageBorderEdge;
}

export interface EditorPageBorder extends EditorPageBorderEdge {
  /** Per-edge overrides; absent edges use the uniform fields above. */
  edges?: EditorPageBorderEdges;
  /** `w:display`: which pages show the border (default all pages). */
  display?: "allPages" | "firstPage" | "notFirstPage" | "oddPage" | "evenPage";
  /** `w:offsetFrom`: measure spacing from page edge or text margin. */
  offsetFrom?: "page" | "text";
  /** `w:zOrder`: draw border behind or in front of document content. */
  zOrder?: "front" | "back";
}

/**
 * Section page numbering (`w:pgNumType`) drives PAGE, PAGEREF and TOC labels.
 * The `format` string is stored verbatim from the OOXML `ST_NumberFormat`
 * vocabulary (decimal, upperRoman, lowerLetter, …) so uncommon values survive
 * round-trip even though the editor only renders a subset.
 */
export interface EditorPageNumbering {
  /** `w:start` — first page number of this section. */
  start?: number;
  /** `w:fmt` — page number format (OOXML `ST_NumberFormat` value). */
  format?: string;
  /** `w:chapStyle` — heading level used for chapter-based page numbers. */
  chapterStyle?: string;
  /** `w:chapSep` — separator between chapter number and page number. */
  chapterSeparator?: string;
}

/**
 * Vertical justification of a section's page contents (`w:vAlign`).
 * `top` is the Word default and is omitted on export.
 */
export type EditorSectionVerticalAlign = "top" | "center" | "both" | "bottom";

/** Section line numbering (`w:lnNumType`). */
export interface EditorLineNumbering {
  /** Label every Nth line (`w:countBy`, default 1). */
  countBy: number;
  /** `w:start`: the value *before* the first label (Word shows start + 1). */
  start: number;
  /** Gap between the label and the text, in px; undefined means automatic. */
  distance?: number;
  restart: "continuous" | "newPage" | "newSection";
}

export type EditorSectionBreakType =
  "nextPage" | "continuous" | "evenPage" | "oddPage" | "nextColumn";

export type EditorSectionTextDirection =
  "lrTb" | "tbRl" | "btLr" | "lrTbV" | "tbRlV" | "tbLrV";

/** Previous semantic section properties stored by `w:sectPrChange`. */
export interface EditorSectionPropertiesSnapshot {
  pageSettings: EditorPageSettings;
  pageBorder?: EditorPageBorder | null;
  pageNumbering?: EditorPageNumbering;
  footnoteSettings?: EditorFootnoteSettings;
  endnoteSettings?: EditorEndnoteSettings;
  noEndnote?: boolean;
  footnoteColumns?: number;
  verticalAlignment?: EditorSectionVerticalAlign;
  /** Direction of the main story in w:sectPr. */
  textDirection?: EditorSectionTextDirection;
  bidi?: boolean;
  /** Previous `w:type`: how that section began. */
  breakType?: EditorSectionBreakType;
  /** `w:paperSrc/@w:val`: printer tray (paper source) for the section. */
  paperTray?: string;
  /** `w:formProt`: section-level form protection (protects form fields). */
  formProtected?: boolean;
}

export interface EditorSection {
  id: string;
  blocks: EditorBlockNode[];
  pageSettings: EditorPageSettings;
  pageBorder?: EditorPageBorder | null;
  header?: EditorBlockNode[];
  firstPageHeader?: EditorBlockNode[];
  evenPageHeader?: EditorBlockNode[];
  footer?: EditorBlockNode[];
  firstPageFooter?: EditorBlockNode[];
  evenPageFooter?: EditorBlockNode[];
  /**
   * How this section *begins* (a page break, a continuous flow, …). Mirrors the
   * editor's own section-break command. OOXML stores `w:type` on this section's
   * own `w:sectPr`. `nextPage` is the Word default and is omitted on export.
   */
  breakType?: EditorSectionBreakType;
  /** `w:pgNumType` — page numbering format, start and chapter. */
  pageNumbering?: EditorPageNumbering;
  /** `w:lnNumType` — line numbering in the left margin. */
  lineNumbering?: EditorLineNumbering;
  /**
   * `w:endnotePr/w:pos="sectEnd"`: endnotes referenced in this section are
   * collected at the end of the section instead of the end of the document.
   * Absent means the document-end default.
   */
  endnotePosition?: "sectEnd";
  /** Section-level `w:footnotePr` overrides (numbering, start, restart, position). */
  footnoteSettings?: EditorFootnoteSettings;
  /** Section-level `w:endnotePr` overrides (numbering, start, restart, position). */
  endnoteSettings?: EditorEndnoteSettings;
  /** `w:noEndnote`: suppress endnotes referenced in this section. */
  noEndnote?: boolean;
  /** `w15:footnoteColumns/@w:val`: independent footnote column count (1..31). */
  footnoteColumns?: number;
  /**
   * `w:docGrid` line grid (`type="lines"`/`"linesAndChars"`): the pitch in px.
   * Layout applies it to grid-eligible paragraphs that carry no pitch of their
   * own, so paragraphs inserted while editing (paste, split, new) snap too.
   */
  lineGrid?: { pitch: number; type?: string | null; charSpace?: number };
  /** `w:vAlign` — vertical justification of page contents. Round-trip only. */
  verticalAlignment?: EditorSectionVerticalAlign;
  /** Direction of the main story in w:sectPr. */
  textDirection?: EditorSectionTextDirection;
  /** `w:bidi` — right-to-left section layout. Round-trip only. */
  bidi?: boolean;
  /**
   * `w:paperSrc/@w:val`: the printer tray (paper source) the section should
   * print from. Round-trip only — no print-tray workflow is provided.
   */
  paperTray?: string;
  /** `w:formProt`: section-level form protection (protects form fields). */
  formProtected?: boolean;
  /** Previous section-property snapshot from `w:sectPrChange`. */
  propertyRevision?: EditorPropertyRevision<EditorSectionPropertiesSnapshot>;
}

/**
 * One `w:font` entry from `word/fontTable.xml`: the document's declaration of a
 * font it uses, with substitution metadata. Preserved for round-trip (and as the
 * basis for future font-substitution decisions).
 */
export interface EditorFontInfo {
  /** `w:font/@w:name`: the font's primary name (e.g. "Calibri"). */
  name: string;
  /** Namespaced to the document, so identically named fonts in different documents can coexist. */
  embedded?: {
    alias: string;
    faces: Partial<
      Record<
        "regular" | "bold" | "italic" | "bolditalic",
        {
          /** Base64 of the original package part, including any DOCX font obfuscation. */
          data: string;
          fontKey?: string;
          subsetted?: string;
          /** Unobfuscated container format of the original font part. */
          format?: "ttf" | "otf" | "woff" | "woff2";
        }
      >
    >;
  };
  /** `w:altName/@w:val`: fallback font name when `name` is unavailable. */
  altName?: string;
  /** `w:family/@w:val`: roman | swiss | modern | script | decorative | auto. */
  family?: string;
  /** `w:pitch/@w:val`: fixed | variable | default. */
  pitch?: string;
  /** `w:charset/@w:val`: character set (hex). */
  charset?: string;
  /** `w:panose1/@w:val`: PANOSE classification (10-byte hex). */
  panose1?: string;
  /** `w:sig` attributes (Unicode/codepage signature bits) preserved verbatim. */
  sig?: Record<string, string>;
}

export type EditorNotePosition =
  "pageBottom" | "beneathText" | "sectEnd" | "docEnd";

export interface EditorFootnoteSettings {
  numberFormat?: EditorFootnoteNumberFormat;
  restart?: EditorFootnoteRestart;
  startAt?: number;
  /** `w:pos/@w:val` placement for footnotes (`pageBottom`/`beneathText`) or endnotes (`sectEnd`/`docEnd`). */
  position?: EditorNotePosition;
}

export interface EditorFootnotes {
  items: Record<string, EditorFootnote>;
  settings?: EditorFootnoteSettings;
  separator?: EditorBlockNode[];
  continuationSeparator?: EditorBlockNode[];
  continuationNotice?: EditorBlockNode[];
}

/**
 * Endnote settings. Reuses the note number-format/restart vocabulary shared
 * with footnotes (both are just "notes" in OOXML terms).
 */
export interface EditorEndnoteSettings {
  numberFormat?: EditorFootnoteNumberFormat;
  restart?: EditorFootnoteRestart;
  startAt?: number;
  position?: EditorNotePosition;
}

export interface EditorEndnotes {
  items: Record<string, EditorEndnote>;
  settings?: EditorEndnoteSettings;
  separator?: EditorBlockNode[];
  continuationSeparator?: EditorBlockNode[];
  continuationNotice?: EditorBlockNode[];
}

/** A building block (Quick Part/AutoText) in `word/glossary/document.xml`. */
export interface EditorBuildingBlock {
  id: string;
  name: string;
  gallery: string;
  category: string;
  description?: string;
  guid?: string;
  style?: string;
  types?: string[];
  behaviors?: string[];
  blocks: EditorBlockNode[];
  /** Unknown `w:docPartPr` children retained for round-trip. */
  unknownPrXml?: string;
}

/** How divergent edits to controls sharing one custom-XML binding resolve. */
export type ContentControlBindingConflictPolicy =
  "fail-closed" | "document-order";

export interface EditorDocument {
  /** Serialized document schema revision. Missing values are treated as v1. */
  schemaVersion?: number;
  id: string;
  pageSettings?: EditorPageSettings;
  design?: EditorDocumentDesign;
  sections?: EditorSection[];
  styles?: Record<string, EditorNamedStyle>;
  settings?: {
    /**
     * OX-012 policy for divergent edits to controls bound to one XML value.
     * `fail-closed` (default) rejects the whole transaction; `document-order`
     * deterministically adopts the first edited value in document order and
     * validates it for every peer. Source-driven value changes never win over
     * an explicit edit.
     */
    contentControlBindingPolicy?: ContentControlBindingConflictPolicy;
    /** Imported Word protection mode and its original XML, including password metadata. */
    documentProtection?: {
      edit?: string;
      enforcement: boolean;
      /** `w:formatting="1"`: restrict formatting to unlocked styles. */
      formatting?: boolean;
      /** `w:documentProtection/@w:cryptProviderType`: cryptographic provider type. */
      cryptProviderType?: string;
      /** `w:documentProtection/@w:hash`: password hash value. */
      hash?: string;
      /** `w:documentProtection/@w:salt`: password salt value. */
      salt?: string;
      /** `w:documentProtection/@w:spinCount`: password hash iteration count. */
      spinCount?: number;
      /** `w:documentProtection/@w:cryptAlgorithmSid`: password algorithm identifier. */
      algorithm?: string;
      sourceXml: string;
    };
    defaultTabStop?: number;
    /** Saved editor zoom percentage (`w:zoom/@w:percent`) restored when the document opens. */
    zoomPercent?: number;
    /** Saved fit mode (`w:zoom/@w:val`): full page, page width or text width. */
    zoomFitMode?: import("@/core/zoom.js").EditorZoomFitMode;
    /** Hide proofing annotations without disabling checks or the review pane. */
    hideSpellingErrors?: boolean;
    hideGrammaticalErrors?: boolean;
    /** Word document-level tracking preferences. */
    trackRevisions?: boolean;
    doNotTrackMoves?: boolean;
    /** `w:themeFontLang` language attributes. */
    themeFontLang?: { val?: string; eastAsia?: string; bidi?: string };
    /** `w:clrSchemeMapping` color-scheme overrides. */
    clrSchemeMapping?: Record<string, string>;
    /** `w:removePersonalInformation`: redact authors/initials and creator metadata when saving. */
    removePersonalInformation?: boolean;
    /** `w:removeDateAndTime`: omit annotation dates when saving comments and revisions. */
    removeDateAndTime?: boolean;
    /** `w:displayBackgroundShape`: display the document background color or image. */
    displayBackgroundShape?: boolean;
    /** `w:allowSpaceOfSameStyleInTable`: keep spacing between same-style paragraphs in table cells. */
    allowSpaceOfSameStyleInTable?: boolean;
    /** `w:doNotUseHTMLParagraphAutoSpacing`: add space before and after adjacent paragraphs instead of collapsing to the larger. */
    doNotUseHTMLParagraphAutoSpacing?: boolean;
    doNotExpandShiftReturn?: boolean;
    /** `w:decimalSymbol`: decimal separator used in formula fields and table formulas. */
    decimalSymbol?: string;
    /** `w:listSeparator`: argument separator used in formula fields. */
    listSeparator?: string;
    /** Apply section line grids to eligible cell paragraphs. */
    adjustLineHeightInTable?: boolean;
    /** `w:autoHyphenation`: automatically hyphenate words at line ends. */
    autoHyphenation?: boolean;
    /** `w:consecutiveHyphenLimit`: max consecutive lines ending with a hyphen (0 = unlimited). */
    consecutiveHyphenLimit?: number;
    /** `w:hyphenationZone`: min trailing gap (points) before a word is hyphenated. */
    hyphenationZone?: number;
    /** `w:doNotHyphenateCaps`: do not hyphenate all-caps words. */
    doNotHyphenateCaps?: boolean;
    /** `w:mirrorMargins`: even pages swap the left and right margins (the gutter moves inside). */
    mirrorMargins?: boolean;
    /** Move the section's binding gutter from the inside edge to the top. */
    gutterAtTop?: boolean;
    /** External template target referenced by `w:attachedTemplate/@r:id`. */
    attachedTemplate?: string;
    /** `w:linkStyles`: update styles from the attached template when the document opens. */
    linkStyles?: boolean;
    /**
     * `w:compatSetting[@w:name="compatibilityMode"]` (Word 2013+ = 15). Layout
     * only: from 15 on, justified lines may shrink their spaces to fit more text.
     * Not re-emitted; source-backed export keeps the original `w:compat`.
     */
    compatibilityMode?: number;
    /** Document-wide equation options from `m:mathPr`. */
    math?: import("./math.js").EditorMathSettings;
    /** `w:characterSpacingControl`: East Asian character spacing compression policy. */
    characterSpacingControl?: string;
    /** `w:drawingGridHorizontalSpacing`: horizontal drawing grid spacing (points). */
    drawingGridHorizontalSpacing?: number;
    /** `w:drawingGridVerticalSpacing`: vertical drawing grid spacing (points). */
    drawingGridVerticalSpacing?: number;
    /** `w:proofState`: document spelling/grammar proofing state. */
    proofState?: {
      spelling?: "clean" | "dirty";
      grammar?: "clean" | "dirty";
    };
    /** `w:rsids/w:rsidRoot/@w:val`: root Word revision save identifier. */
    rsidRoot?: string;
    /** `w:rsids/w:rsid/@w:val`: Word revision save identifiers. */
    rsids?: string[];
    /** `w14:docId/@w:val`: Word document identifier. */
    docId?: string;
    /**
     * `w:mailMerge`: mail-merge settings (`w:mailMerge` attributes plus
     * `w:headerSource`/`w:dataSource` child elements). Round-trip only — no
     * mail-merge connection setup or field authoring workflow is provided.
     */
    mailMerge?: {
      /** `w:mailMerge/@w:viewMergedData`: show merged data in the main document. */
      viewMergedData?: boolean;
      /** `w:mailMerge/@w:mainDocumentType`: main document type. */
      mainDocumentType?: string;
      /** `w:mailMerge/@w:dataType`: data source type. */
      dataType?: string;
      /** `w:mailMerge/@w:checkErrors`: how to handle mail-merge errors. */
      checkErrors?: string;
      /** `w:mailMerge/@w:destination`: merge output destination. */
      destination?: string;
      /** `w:mailMerge/@w:sendMailMessage`: send as email message. */
      sendMailMessage?: boolean;
      /** `w:mailMerge/@w:mailSubject`: email subject line. */
      mailSubject?: string;
      /** `w:mailMerge/@w:mailAsAttachment`: send as email attachment. */
      mailAsAttachment?: boolean;
      /** `w:mailMerge/@w:doNotSuppressBlankLines`: don't suppress blank lines. */
      doNotSuppressBlankLines?: boolean;
      /** `w:mailMerge/@w:updateFields`: update fields before merge. */
      updateFields?: boolean;
      /** `w:headerSource/@w:val`: header source document path. */
      headerSource?: string;
      /** `w:dataSource/@w:val`: data source document path. */
      dataSource?: string;
    };
  };
  /**
   * Original OPC package snapshot for an imported DOCX. The object is shared
   * across editor-state clones and is not traversed by layout or hot mutation
   * paths. It is the preservation source for unsupported package parts.
   */
  sourcePackage?: EditorDocxSourcePackage;
  /** Package flavor used by canonical export: document, macro-enabled or template. */
  packageFlavor?: "docx" | "docm" | "dotx" | "dotm";
  /**
   * Explicit deletion intents for uniquely identified opaque main-story
   * objects. Immutable state metadata travels with undo/redo snapshots;
   * never mutate the shared original OPC package to record an edit.
   */
  /** At most one pending cross-story move per source snapshot. Derived
   * relationship IDs are deliberately not stored as authority. */
  opaqueRelocationIntent?: Readonly<{
    ownerPath: string;
    ordinal: number;
    signature: string;
    destinationOwner: string;
  }>;
  /** One pending, source-backed chart extent edit. The source fragment stays
   * immutable; the model dimensions and this intent travel with history. */
  nativeChartResizeIntent?: Readonly<{
    ownerPath: string;
    ordinal: number;
    signature: string;
    paragraphId: string;
    runId: string;
    cx: number;
    cy: number;
  }>;
  /** Pending inline-to-anchor conversion or same-owner anchor offset edit; original run remains unchanged
   * until a source-preserving export applies the authorized container edit. */
  nativeChartAnchorIntent?: Readonly<{
    ownerPath: string;
    ordinal: number;
    signature: string;
    paragraphId: string;
    runId: string;
    placement: NativeChartAnchorPlacement;
  }>;
  /** Pending source-backed chart cache/workbook data edit. The source chart
   * XML and embedded workbook remain immutable; export re-derives and applies
   * the bounded patch from the original package. */
  nativeChartDataIntent?: Readonly<{
    ownerPath: string;
    ordinal: number;
    signature: string;
    paragraphId: string;
    runId: string;
    draft: EditorNativeChartDataDraft;
  }>;
  /** Pending bounded SmartArt source text/cache edit. Original OPC bytes remain immutable. */
  nativeSmartArtTextIntent?: SmartArtSourceTextIntent;
  opaqueDeletionIntents?: ReadonlyArray<{
    ownerPath: string;
    ordinal: number;
    signature: string;
  }>;
  /**
   * Out-of-band asset registry. Image runs reference entries here using
   * `src = "asset:<id>"`. The map itself is treated as append-only and is
   * deliberately excluded from per-keystroke equality checks/signatures.
   */
  assets?: Record<string, EditorAsset>;
  footnotes?: EditorFootnotes;
  endnotes?: EditorEndnotes;
  /** `w:latentStyles`: document-level latent style definitions and defaults. */
  latentStyles?: EditorLatentStyles;
  /**
   * Bookmark registry (`w:bookmarkStart`/`w:bookmarkEnd`). Targets for internal
   * hyperlinks (`#name`) and cross-references.
   */
  bookmarks?: EditorBookmarks;
  /**
   * Editable permission-range registry (`w:permStart`/`w:permEnd`). Ranges
   * matching the current author stay editable while read-only or comments-only
   * document protection is enforced.
   */
  permissionRanges?: EditorPermissionRanges;
  /**
   * Bibliography source registry (Word's `b:Sources` data store). Sources can
   * be referenced by `CITATION` fields and emitted by a `BIBLIOGRAPHY` field.
   */
  bibliographySources?: EditorBibliographySources;
  /**
   * Comment registry (`w:commentRangeStart`/`w:commentRangeEnd` +
   * `word/comments.xml` bodies). Each comment owns a highlighted range and a
   * body shown in a hover/click popup.
   */
  comments?: EditorComments;
  /** Document-level building blocks (`word/glossary/document.xml`). */
  glossary?: EditorBuildingBlock[];
  /**
   * Verbatim modern comment metadata parts discovered by relationship type.
   * Preserved through canonical export so Word identities and thread metadata
   * are never fabricated or silently dropped.
   */
  commentMetadataParts?: CommentMetadataParts;
  /**
   * Local review activity for the editor document. Not a DOCX comment part,
   * authenticated server audit, or immutable event log. Part of undo/redo.
   */
  reviewActivity?: EditorReviewActivity[];
  /**
   * `word/fontTable.xml` entries: the fonts the document declares, with
   * substitution metadata. Preserved on import and re-emitted on export.
   */
  fontTable?: EditorFontInfo[];
  /** Qualified plain-text document properties read from OPC core and custom parts. */
  documentProperties?: {
    core?: Record<string, string>;
    custom?: Record<string, string>;
    customTypes?: Record<string, "text" | "bool" | "integer" | "float">;
  };
  /** Imported w:docVars plain-text values. */
  documentVariables?: Record<string, string>;
  /** Actual document lifecycle timestamps, epoch milliseconds. Missing means unknown. */
  coreTimestamps?: { created?: number; saved?: number; printed?: number };
  metadata?: {
    title?: string;
    [key: string]: unknown;
  };
}
