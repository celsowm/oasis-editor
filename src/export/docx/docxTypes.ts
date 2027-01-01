import type {
  EditorBlockNode,
  EditorImageBorder,
  EditorImageCrop,
  EditorImageCropShape,
  EditorImageCropFit,
  EditorImageFillMode,
  EditorImageFloatingLayout,
  EditorParagraphListStyle,
  EditorWrapPolygonPoint,
  EditorDrawingRelativeSize,
  EditorTextStyle,
  EditorTextWarp,
} from "@/core/model.js";
import type { EditorListOoxmlNumberingMetadata } from "@/ooxml/word/numberingMetadata.js";
import type { BookmarkEventsByParagraph } from "./bookmarksXml.js";
import type { PermissionRangeEventsByParagraph } from "./permissionRangesXml.js";

/** Comment range boundary projected into a paragraph's inline run stream. */
export interface CommentBoundaryEvent {
  kind: "start" | "end" | "reference";
  /** Character offset into the paragraph's flattened text. */
  offset: number;
  /** Stable emit order for boundaries that share an offset. */
  seq: number;
  /** Allocated DOCX `w:id`. */
  wId: number;
}

export type CommentEventsByParagraph = Map<string, CommentBoundaryEvent[]>;

export interface NumberingLevelDefinition {
  kind: EditorParagraphListStyle["kind"];
  level: number;
  format?: NonNullable<EditorParagraphListStyle["format"]>;
  startAt?: number;
  levelText?: string;
  nullText?: boolean;
  suffix?: EditorParagraphListStyle["suffix"];
  alignment?: EditorParagraphListStyle["alignment"];
  legal?: boolean;
  bulletGlyph?: string;
  bulletFont?: string;
  labelStyle?: EditorTextStyle;
  ooxml?: EditorListOoxmlNumberingMetadata;
}

export interface NumberingDefinition {
  abstractNumId: number;
  numId: number;
  multiLevelType?: "singleLevel" | "multilevel" | "hybridMultilevel";
  nsid?: string;
  tmpl?: string;
  restartAfterBreak?: boolean;
  levels: NumberingLevelDefinition[];
}

export interface DocChartEntry {
  rId: string;
  target: string;
  runId: string;
  chartPath: string;
  docPrId: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
  floating?: EditorImageFloatingLayout;
  xml: string;
}

export interface DocSmartArtPart {
  attribute: "dm" | "lo" | "qs" | "cs" | "drawing";
  relationship: string;
  rId: string;
  path: string;
  contentType: string;
  xml: string;
}

export interface DocSmartArtEntry {
  runId: string;
  docPrId: number;
  cx: number;
  cy: number;
  parts: DocSmartArtPart[];
}

export interface DocContext {
  /** Internal source-backed rebuild only; exact raw fragments from fresh source inspection. */
  authorizedOpaqueFragments?: ReadonlyMap<
    string,
    { signature: string; kind: string; relationshipIds: readonly string[] }
  >;
  numberingInfo: Map<string, { numId: number; level: number }>;
  definitions: NumberingDefinition[];
  images: Array<{
    rId: string;
    target: string;
    kind: "embedded" | "linked";
    base64?: string;
    runId: string;
    cx: number;
    cy: number;
    alt?: string;
    title?: string;
    crop?: EditorImageCrop;
    cropShape?: EditorImageCropShape;
    cropFit?: EditorImageCropFit;
    fillMode?: EditorImageFillMode;
    fillRect?: import("@/core/model.js").EditorImageFillRect;
    tile?: import("@/core/model.js").EditorImageTile;
    border?: EditorImageBorder;
    rotation?: number;
    flipH?: boolean;
    flipV?: boolean;
    transparency?: number;
    floating?: EditorImageFloatingLayout;
    wrapPolygon?: EditorWrapPolygonPoint[];
    hidden?: boolean;
    decorative?: boolean;
    hyperlink?: string;
    relativeWidth?: EditorDrawingRelativeSize;
    relativeHeight?: EditorDrawingRelativeSize;
  }>;
  imageMap: Map<string, string>;
  /** Generated ChartML parts for authored native charts in this story. */
  charts: DocChartEntry[];
  /** Maps an authored native-chart run id to its allocated relationship id. */
  chartMap: Map<string, string>;
  smartArts: DocSmartArtEntry[];
  /**
   * Maps a text-box run id to the unique `wp:docPr/@id` assigned to its
   * drawing. Text boxes carry no relationship (unlike images), so their docPr
   * ids come from a dedicated counter to stay globally unique.
   */
  textBoxDocPrIds: Map<string, number>;
  textBoxDrawingMetadata?: Map<string, TextBoxDrawingMetadata>;
  hyperlinks: Array<{ rId: string; href: string }>;
  hyperlinkMap: Map<string, string>;
  /**
   * Maps `EditorFootnote.id` to the numeric `w:id` value used when emitting
   * `<w:footnoteReference w:id="N"/>` in the document body. Empty when the
   * document has no footnotes.
   */
  footnoteIdMap?: Map<string, number>;
  /**
   * Maps `EditorEndnote.id` to the numeric `w:id` value used when emitting
   * `<w:endnoteReference w:id="N"/>` in the document body. Empty when the
   * document has no endnotes.
   */
  endnoteIdMap?: Map<string, number>;
  /**
   * Per-paragraph bookmark boundary events (`w:bookmarkStart`/`w:bookmarkEnd`),
   * keyed by `EditorParagraphNode.id`. Shared across all part contexts since
   * paragraph ids are globally unique.
   */
  bookmarkEventsByParagraph?: BookmarkEventsByParagraph;
  /**
   * Per-paragraph permission-range boundary events (`w:permStart`/`w:permEnd`),
   * keyed by `EditorParagraphNode.id`. Shared across all part contexts since
   * paragraph ids are globally unique.
   */
  permissionRangeEventsByParagraph?: PermissionRangeEventsByParagraph;
  /**
   * Per-paragraph comment boundary events (`w:commentRangeStart`/`End` +
   * `w:commentReference`), keyed by `EditorParagraphNode.id`. Shared across all
   * part contexts since paragraph ids are globally unique.
   */
  commentEventsByParagraph?: CommentEventsByParagraph;
}

export interface TextBoxDrawingMetadata {
  hidden?: boolean;
  decorative?: boolean;
  hyperlink?: string;
  relativeWidth?: EditorDrawingRelativeSize;
  relativeHeight?: EditorDrawingRelativeSize;
  textWarp?: EditorTextWarp;
}

export interface NumberingContext {
  numberingInfo: Map<string, { numId: number; level: number }>;
  /** `w:numPr` emitted inside `w:style/w:pPr` for style-driven lists. */
  styleNumbering?: Map<string, { numId: number; level: number }>;
  definitions: NumberingDefinition[];
}

export interface ExportBuildState {
  authorizedOpaqueFragments?: ReadonlyMap<
    string,
    { signature: string; kind: string; relationshipIds: readonly string[] }
  >;
  nextImageId: number;
  /**
   * Next `wp:docPr/@id` for a text-box drawing. Starts in a high range so it
   * never collides with image docPr ids (which are derived from small image
   * relationship numbers).
   */
  nextTextBoxDocPrId: number;
  nextChartId: number;
  nextSmartArtId: number;
  nextSmartArtDocPrId: number;
  /** High base for authored chart `wp:docPr/@id` values. */
  nextChartDocPrId: number;
  /** Source-package part paths that generated chart parts must not overwrite. */
  occupiedPartPaths?: ReadonlySet<string>;
  /** Source-package relationship ids that generated chart relationships must not reuse. */
  occupiedRelationshipIds?: ReadonlySet<string>;
}

export interface PartDefinition {
  kind: "header" | "footer";
  type: "default" | "first" | "even";
  path: string;
  relId: string;
  blocks: EditorBlockNode[];
  context: DocContext;
}

export interface SectionReferenceDefinition {
  header?: Partial<Record<"default" | "first" | "even", { relId: string }>>;
  footer?: Partial<Record<"default" | "first" | "even", { relId: string }>>;
}
