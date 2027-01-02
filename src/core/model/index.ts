/**
 * Barrel file for the refactored `src/core/model/` module.
 *
 * The public surface (types, functions, constants) is byte-for-byte
 * equivalent to the original `src/core/model.ts`, so all `import`
 * statements that pointed there continue to work via the barrel
 * re-export in `src/core/model.ts`.
 */

// ---- Types (data) ----
export type {
  ChartWrap,
  NativeChartAnchorPlacement,
  EditorNativeChartData,
  EditorNativeChartDataDraft,
  EditorNativeChartDataDraftSeries,
} from "./types/nativeChart.js";
export type { EditorNativeSmartArtData } from "./types/nativeSmartArt.js";

export type {
  EditorUnderlineStyle,
  EditorLigatures,
  EditorNumberSpacing,
  EditorNumberForm,
  EditorTextLanguage,
  EditorEastAsianLayout,
  EditorLsdException,
  EditorLatentStyles,
  EditorRubyAlign,
  EditorRubyData,
  EditorBorderStyle,
  EditorShadingPattern,
  EditorEmphasisMark,
  EditorTabStop,
  EditorParagraphListStyle,
  EditorPictureBullet,
  EditorImageCrop,
  EditorImageCropShape,
  EditorImageCropFit,
  EditorImageFillMode,
  EditorImageFillRect,
  EditorImageTile,
  EditorLineDash,
  EditorLineCap,
  EditorLineJoin,
  EditorLineDashStop,
  EditorOutlineLineStyle,
  EditorImageBorder,
  EditorImageFloatingPosition,
  EditorImageFloatingLayout,
  EditorImageRunData,
  EditorWrapPolygonPoint,
  EditorDrawingRelativeSize,
  EditorTextWarp,
  EditorFieldData,
  EditorFieldChar,
  EditorLegacyFormFieldData,
  EditorFootnoteReferenceData,
  EditorEndnoteReferenceData,
  PageNumberFormat,
  EditorRevision,
  EditorRevisionMetadata,
  EditorMoveRangeMarker,
  EditorNumberingRevision,
  EditorStructuralRevision,
  EditorPropertyRevision,
  EditorAsset,
  EditorFootnoteNumberFormat,
  EditorFootnoteRestart,
  EditorDocxWidthValue,
  EditorTableLayout,
  EditorTableRowHeightRule,
  EditorGradientStop,
  EditorColorTransform,
  EditorColorTransformType,
  EditorTextFill,
  EditorTextOutline,
  EditorTextShadow,
  EditorGlow,
  EditorReflection,
} from "./types/primitives.js";

export type {
  EditorTextStyle,
  EditorParagraphStyle,
  EditorTableStyle,
  EditorTableFloatingLayout,
  EditorTableConditionalFormat,
  EditorConditionalRowStyle,
  EditorTableConditionalType,
  EditorTableConditionalFlags,
  EditorTableCellStyle,
  EditorNamedStyle,
} from "./types/styles.js";

export type {
  EditorRunBase,
  EditorOpaqueRunData,
  EditorHorizontalRuleRunData,
  EditorSignatureLinePreview,
  EditorSignatureLineRunData,
  EditorTextRun,
  EditorTextBoxShape,
  EditorLineArrowhead,
  EditorConnectorEndpoint,
  EditorShapeFill,
  EditorShapeEffects,
  EditorShapeOuterShadow,
  EditorShapeGlow,
  EditorShapeSoftEdge,
  EditorShapeFreeform,
  EditorFreeformInk,
  EditorFreeformPath,
  EditorFreeformPathPoint,
  EditorTextBoxBody,
  EditorTextBoxData,
  EditorShapeGroup,
  EditorShapeGroupChild,
  EditorShapeCanvasStyle,
  EditorDropCap,
  EditorSdtBlockWrapper,
  EditorCustomXmlWrapper,
  EditorSdtPr,
  EditorSdtSubtype,
  EditorSdtListItem,
  EditorSdtDataBinding,
  EditorParagraphMark,
  EditorParagraphNode,
  EditorTableCellNode,
  EditorTableRowStyle,
  EditorTableRowNode,
  EditorTableNode,
  EditorBlockNode,
} from "./types/nodes.js";
export type {
  EditorMathNode,
  EditorMathText,
  EditorMathFraction,
  EditorMathRadical,
  EditorMathScript,
  EditorMathDelimiter,
  EditorMathAccent,
  EditorMathNary,
  EditorMathLimit,
  EditorMathMatrix,
  EditorMathBox,
  EditorMathGroup,
  EditorMathRaw,
  EditorMathStyle,
  EditorMathExpression,
  EditorMathSettings,
} from "./types/math.js";
export {
  EMPTY_EDITOR_MATH_EXPRESSION,
  MATH_OBJECT_REPLACEMENT,
} from "./types/math.js";

export type { RunKind, RunOfKind, RunVisitor } from "./runKind.js";
export {
  getRunKind,
  isInlineObjectRun,
  visitRun,
  getRunImage,
  getRunTextBox,
  getRunField,
  getRunFieldChar,
  getRunFieldInstruction,
  getRunFootnoteReference,
  getRunEndnoteReference,
  getRunSym,
  getRunMath,
  getRunRuby,
  getRunNativeChart,
  getRunNativeSmartArt,
  getRunOpaque,
  getRunHorizontalRule,
  getRunSignatureLine,
} from "./runKind.js";

export type { EditorFootnote } from "./types/documentFootnotes.js";
export type { EditorEndnote } from "./types/documentEndnotes.js";
export type {
  EditorBookmark,
  EditorBookmarkAnchor,
  EditorBookmarks,
} from "./types/documentBookmarks.js";
export type {
  EditorPermissionRange,
  EditorPermissionRangeAnchor,
  EditorPermissionRanges,
} from "./types/documentPermissionRanges.js";
export type {
  EditorBibliographySource,
  EditorBibliographySources,
} from "./types/bibliographySources.js";
export type {
  EditorComment,
  EditorCommentAnchor,
  EditorComments,
} from "./types/documentComments.js";
export type {
  EditorReviewActivity,
  EditorReviewActivityKind,
} from "./types/documentReviewActivity.js";
export type {
  EditorOpcPartKind,
  EditorOpcPartEncoding,
  EditorOpcRelationship,
  EditorOpcContentTypes,
  EditorOpcPart,
  EditorDocxDiagnostic,
  EditorDocxSourcePackage,
  EditorDocxOpaqueObject,
} from "./types/docxSourcePackage.js";

export type {
  EditorPageMargins,
  EditorPageSettings,
  EditorColumnsSettings,
  EditorSection,
  EditorSectionBreakType,
  EditorSectionPropertiesSnapshot,
  EditorLineNumbering,
  EditorPageNumbering,
  EditorSectionVerticalAlign,
  EditorSectionTextDirection,
  EditorFontInfo,
  EditorFootnoteSettings,
  EditorNotePosition,
  EditorFootnotes,
  EditorEndnoteSettings,
  EditorEndnotes,
  EditorDocumentDesign,
  EditorThemeData,
  EditorWatermark,
  EditorPageBackgroundPicture,
  EditorPageBorder,
  EditorPageBorderEdge,
  EditorPageBorderEdges,
  EditorDocument,
  EditorBuildingBlock,
  ContentControlBindingConflictPolicy,
} from "./types/document.js";

export type {
  EditorPosition,
  EditorSelection,
  EditorEditingZone,
} from "./types/selection.js";

export type {
  EditorCaretSlot,
  EditorLayoutFragmentChar,
  EditorLayoutFragment,
  EditorLayoutLine,
  EditorResolvedTab,
  EditorLayoutDisplayOffsetSpan,
  EditorLayoutParagraph,
  EditorLayoutBlock,
  TableCellBlockPosition,
  EditorLayoutPage,
  EditorLayoutDocument,
  FloatingNativeChart,
} from "./types/layout.js";

export type { EditorState, ReviewDisplayMode } from "./editorState.js";

// ---- Constants ----
export { EDITOR_ASSET_REF_PREFIX } from "./types/primitives.js";
export {
  DEFAULT_TEXT_STYLE,
  DEFAULT_PARAGRAPH_STYLE,
  EFFECTIVE_TEXT_STYLE_DEFAULTS,
  EFFECTIVE_PARAGRAPH_STYLE_DEFAULTS,
} from "./styleDefaults.js";
export { DEFAULT_EDITOR_PAGE_SETTINGS } from "./pageGeometry.js";

// ---- Paragraph-local queries ----
export {
  getParagraphText,
  getParagraphLength,
  getRunIndex,
  getRunStartOffset,
  paragraphOffsetToPosition,
  paragraphOffsetToFieldPosition,
  hasFieldBoundaryAtOffset,
  positionToParagraphOffset,
} from "./queries.js";

// ---- Style resolution (DIP via createObjectMerger<T>) ----
export {
  textStyleMerger,
  paragraphStyleMerger,
  mergeTextStyles,
  mergeParagraphStyles,
  resolveDefaultParagraphStyleId,
  resolveNamedTextStyle,
  resolveNamedParagraphStyle,
  resolveEffectiveTextStyle,
  resolveEffectiveTextStyleForParagraph,
  resolveEffectiveParagraphStyle,
} from "./styleResolution.js";
export type { StyleMerger, Mergeable } from "./styleResolution.js";
export {
  resolveTextStyleForChar,
  resolveTextScript,
} from "./scriptTextStyle.js";
export type { EditorTextScript } from "./scriptTextStyle.js";
export { isSymbolFont, mapSymbolText, symbolChar } from "./symbolFonts.js";
export {
  AUTO_PARAGRAPH_SPACING_PX,
  resolveParagraphSpacingBefore,
  resolveParagraphSpacingAfter,
} from "./paragraphSpacing.js";

// ---- Assets ----
export { resolveImageSrc } from "./assets.js";

// ---- Page geometry ----
export {
  normalizePageSettings,
  getDocumentPageSettings,
  getPageContentWidth,
  getLayoutPageSettings,
  getPageColumnRects,
  getPageHeaderZoneTop,
  getPageBodyTop,
  getPageFooterReferenceTop,
  getPageBodyBottom,
  getPageHeaderZoneHeight,
  getPageFooterZoneTop,
  getPageFooterZoneHeight,
  getPageContentHeight,
} from "./pageGeometry.js";

// ---- Document sections ----
export {
  getDocumentSections,
  getDocumentSectionsCanonical,
  getLayoutSections,
} from "./documentSections.js";

// ---- Document paragraph index (OCP via DocumentIndexBuilder) ----
export {
  DocumentIndexBuilder,
  getDocumentParagraphIndex,
  getDocumentParagraphs,
  getDocumentParagraphsCanonical,
  getParagraphById,
  findParagraphLocation,
  findParagraphTableLocation,
  findParagraphTablePathLocation,
  resolveTablePath,
  WeakMapDocumentIndexCache,
} from "./documentIndex.js";
export type {
  EditorParagraphLocation,
  TableLocation,
  TablePathSegment,
  DocumentParagraphIndexEntry,
  DocumentIndexCache,
} from "./documentIndex.js";

// ---- Paragraph walker ----
export {
  getBlockParagraphs,
  collectSectionParagraphs,
} from "./paragraphWalker.js";

// ---- List numbering ----
export {
  buildListLabels,
  buildListNumberContexts,
  resolveListLabel,
  resolveParagraphList,
} from "./listNumbering.js";

// ---- Editing zones (LSP via tryGet* variant) ----
export {
  getActiveSectionIndex,
  getActiveZone,
  getEditableBlocksForZone,
  tryGetEditableBlocksForZone,
  getActiveSectionBlocks,
  getParagraphs,
  syncActiveSectionToSelection,
} from "./editingZones.js";

// ---- Header/footer story kinds ----
export {
  getHeaderFooterStoryKey,
  getSectionHeaderFooterBlocks,
  setSectionHeaderFooterBlocks,
} from "./headerFooterStories.js";
export type {
  HeaderFooterSide,
  HeaderFooterStoryKind,
  HeaderFooterStoryKey,
} from "./headerFooterStories.js";
