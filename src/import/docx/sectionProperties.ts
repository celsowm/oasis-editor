import { type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorColumnsSettings,
  EditorNamedStyle,
  EditorLineNumbering,
  EditorPageNumbering,
  EditorPageSettings,
  EditorPageBorder,
  EditorPageBorderEdge,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorSectionVerticalAlign,
  EditorSectionTextDirection,
  EditorSectionPropertiesSnapshot,
  EditorPropertyRevision,
  EditorFootnoteSettings,
  EditorEndnoteSettings,
} from "@/core/model.js";
import { resolveEffectiveTextStyleForParagraph } from "@/core/model.js";
import { DEFAULT_FONT_SIZE_PX } from "@/core/units.js";
import {
  WORD_NS,
  OFFICE_REL_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
  parseOnOffProperty,
  parseTextDirection,
  WORD15_NS,
} from "./xmlHelpers.js";
import { twipsToExactPx, twipsToPx } from "./units.js";
import { parseNoteSettings, type DocxSettings } from "./settings.js";
import { parseRevisionMetadata } from "./revisionMetadata.js";

export interface SectionProperties {
  pageSettings?: EditorPageSettings;
  pageBorder?: EditorPageBorder;
  headerRIds: Partial<Record<"default" | "first" | "even", string>>;
  footerRIds: Partial<Record<"default" | "first" | "even", string>>;
  docGridLinePitchPx?: number;
  docGridMode?: "explicit";
  docGridType?: string | null;
  docGridCharSpace?: number;
  /**
   * `w:type` — section break type. In OOXML this sits on the sectPr that
   * *ends* a section and describes how the *following* section begins; the
   * import driver applies the off-by-one when building `EditorSection` objects.
   */
  breakType?: "nextPage" | "continuous" | "evenPage" | "oddPage" | "nextColumn";
  /** `w:pgNumType` — page numbering format, start and chapter. */
  pageNumbering?: EditorPageNumbering;
  lineNumbering?: EditorLineNumbering;
  endnotePosition?: "sectEnd";
  footnoteSettings?: EditorFootnoteSettings;
  endnoteSettings?: EditorEndnoteSettings;
  noEndnote?: boolean;
  footnoteColumns?: number;
  /** `w:vAlign` — vertical justification of page contents. */
  verticalAlignment?: EditorSectionVerticalAlign;
  textDirection?: EditorSectionTextDirection;
  /** `w:bidi` — right-to-left section layout. Round-trip only. */
  bidi?: boolean;
  /**
   * `w:paperSrc/@w:val` — printer tray (paper source) for the section.
   * ST_PaperSource; arbitrary tray names and decimal values are preserved.
   */
  paperTray?: string;
  /** `w:formProt` — section-level form protection (protects form fields). */
  formProtected?: boolean;
  propertyRevision?: EditorPropertyRevision<EditorSectionPropertiesSnapshot>;
}

const DEFAULT_SECTION_PAGE_SETTINGS: EditorPageSettings = {
  width: 816,
  height: 1056,
  orientation: "portrait",
  margins: {
    top: 96,
    right: 96,
    bottom: 96,
    left: 96,
    header: 48,
    footer: 48,
    gutter: 0,
  },
};

function sectionPropertiesSnapshot(
  properties: SectionProperties,
  fallbackPageSettings?: EditorPageSettings,
): EditorSectionPropertiesSnapshot {
  return {
    pageSettings:
      properties.pageSettings ??
      fallbackPageSettings ??
      DEFAULT_SECTION_PAGE_SETTINGS,
    ...(properties.pageBorder ? { pageBorder: properties.pageBorder } : {}),
    ...(properties.pageNumbering
      ? { pageNumbering: properties.pageNumbering }
      : {}),
    ...(properties.footnoteSettings
      ? { footnoteSettings: properties.footnoteSettings }
      : {}),
    ...(properties.endnoteSettings
      ? { endnoteSettings: properties.endnoteSettings }
      : {}),
    ...(properties.noEndnote !== undefined
      ? { noEndnote: properties.noEndnote }
      : {}),
    ...(properties.footnoteColumns !== undefined
      ? { footnoteColumns: properties.footnoteColumns }
      : {}),
    ...(properties.verticalAlignment
      ? { verticalAlignment: properties.verticalAlignment }
      : {}),
    ...(properties.textDirection
      ? { textDirection: properties.textDirection }
      : {}),
    ...(properties.bidi !== undefined ? { bidi: properties.bidi } : {}),
    ...(properties.paperTray ? { paperTray: properties.paperTray } : {}),
    ...(properties.formProtected !== undefined
      ? { formProtected: properties.formProtected }
      : {}),
    ...(properties.breakType ? { breakType: properties.breakType } : {}),
  };
}

function isXmlTrue(value: string | null | undefined): boolean {
  return value === "1" || value === "true" || value === "on";
}

function parseColumns(sectPr: XmlElement): EditorColumnsSettings | undefined {
  const cols = getFirstChildByTagNameNS(sectPr, WORD_NS, "cols");
  if (!cols) {
    return undefined;
  }
  const count = Number.parseInt(getAttributeValue(cols, "num") ?? "1", 10);
  if (!Number.isFinite(count) || count <= 1) {
    return undefined;
  }
  const space = twipsToPx(getAttributeValue(cols, "space"), 0);
  const sepAttr = getAttributeValue(cols, "sep");
  const equalWidthAttr = getAttributeValue(cols, "equalWidth");
  const colChildren = getChildrenByTagNameNS(cols, WORD_NS, "col");
  const explicit = colChildren.map((col): { width: number; space: number } => ({
    width: twipsToPx(getAttributeValue(col, "w"), 0),
    space: twipsToPx(getAttributeValue(col, "space"), space),
  }));
  // `w:equalWidth` defaults to true; explicit per-column widths only matter
  // when the section is declared unequal.
  const equalWidth = equalWidthAttr == null ? true : isXmlTrue(equalWidthAttr);

  return {
    count,
    space,
    ...(isXmlTrue(sepAttr) ? { separator: true } : {}),
    ...(equalWidth ? {} : { equalWidth: false }),
    ...(!equalWidth && explicit.length > 0 ? { columns: explicit } : {}),
  };
}

export function parseSectionProperties(sectPr: XmlElement): SectionProperties {
  const pageSize = getFirstChildByTagNameNS(sectPr, WORD_NS, "pgSz");
  const pageMargins = getFirstChildByTagNameNS(sectPr, WORD_NS, "pgMar");
  const columns = parseColumns(sectPr);
  const pageBorders = getFirstChildByTagNameNS(sectPr, WORD_NS, "pgBorders");
  const parseBorderEdge = (
    name: "top" | "right" | "bottom" | "left",
  ): EditorPageBorderEdge | undefined => {
    const node = getFirstChildByTagNameNS(pageBorders, WORD_NS, name);
    if (!node) return undefined;
    const val = getAttributeValue(node, "val");
    if (!val || val === "nil" || val === "none") return undefined;
    const color = getAttributeValue(node, "color") ?? "000000";
    const size = Number.parseInt(getAttributeValue(node, "sz") ?? "0", 10);
    const space = Number(getAttributeValue(node, "space") ?? "0");
    const style =
      val === "double" || val === "dashed" || val === "dotted" ? val : "single";
    return {
      style: style as EditorPageBorder["style"],
      color: `#${color.replace(/^#/, "")}`,
      width: Number.isFinite(size) && size > 0 ? size / 8 : 1,
      distance: Number.isFinite(space) ? space : 0,
      ...(style === "single" &&
      !["single", "thick", "medium", "thin"].includes(val)
        ? { sourceStyle: val }
        : {}),
    };
  };
  const borderEdges = {
    top: parseBorderEdge("top"),
    right: parseBorderEdge("right"),
    bottom: parseBorderEdge("bottom"),
    left: parseBorderEdge("left"),
  };
  const primaryEdge =
    borderEdges.top ??
    borderEdges.right ??
    borderEdges.bottom ??
    borderEdges.left;
  const displayAttr = getAttributeValue(pageBorders, "display");
  const offsetFromAttr = getAttributeValue(pageBorders, "offsetFrom");
  const zOrderAttr = getAttributeValue(pageBorders, "zOrder");
  const pageBorder: EditorPageBorder | undefined = primaryEdge
    ? {
        ...primaryEdge,
        edges: Object.fromEntries(
          Object.entries(borderEdges).filter(
            ([, value]) => value !== undefined,
          ),
        ) as NonNullable<EditorPageBorder["edges"]>,
        ...(displayAttr === "allPages" ||
        displayAttr === "firstPage" ||
        displayAttr === "notFirstPage" ||
        displayAttr === "oddPage" ||
        displayAttr === "evenPage"
          ? { display: displayAttr }
          : {}),
        ...(offsetFromAttr === "page" || offsetFromAttr === "text"
          ? { offsetFrom: offsetFromAttr }
          : {}),
        ...(zOrderAttr === "front" || zOrderAttr === "back"
          ? { zOrder: zOrderAttr }
          : {}),
      }
    : undefined;

  let pageSettings: EditorPageSettings | undefined;
  if (pageSize || pageMargins || columns) {
    const width = twipsToPx(getAttributeValue(pageSize, "w"), 816);
    const height = twipsToPx(getAttributeValue(pageSize, "h"), 1056);
    const orientationValue = getAttributeValue(pageSize, "orient");

    pageSettings = {
      width,
      height,
      orientation:
        orientationValue === "landscape"
          ? "landscape"
          : orientationValue === "portrait"
            ? "portrait"
            : width > height
              ? "landscape"
              : "portrait",
      margins: {
        top: twipsToExactPx(getAttributeValue(pageMargins, "top"), 96),
        right: twipsToExactPx(getAttributeValue(pageMargins, "right"), 96),
        bottom: twipsToExactPx(getAttributeValue(pageMargins, "bottom"), 96),
        left: twipsToExactPx(getAttributeValue(pageMargins, "left"), 96),
        header: twipsToExactPx(getAttributeValue(pageMargins, "header"), 48),
        footer: twipsToExactPx(getAttributeValue(pageMargins, "footer"), 48),
        gutter: twipsToExactPx(getAttributeValue(pageMargins, "gutter"), 0),
      },
      ...(columns ? { columns } : {}),
    };
  }

  const parseSectionReferences = (
    localName: "headerReference" | "footerReference",
  ): Partial<Record<"default" | "first" | "even", string>> => {
    const refs: Partial<Record<"default" | "first" | "even", string>> = {};
    for (const ref of getChildrenByTagNameNS(sectPr, WORD_NS, localName)) {
      const type = ref.getAttributeNS(WORD_NS, "type") || "default";
      if (type !== "default" && type !== "first" && type !== "even") {
        continue;
      }
      const rId = ref.getAttributeNS(OFFICE_REL_NS, "id");
      if (rId) {
        refs[type] = rId;
      }
    }
    return refs;
  };
  const headerRIds = parseSectionReferences("headerReference");
  const footerRIds = parseSectionReferences("footerReference");
  const docGrid = getFirstChildByTagNameNS(sectPr, WORD_NS, "docGrid");
  const docGridType = getAttributeValue(docGrid, "type");
  const charSpace = Number(
    getAttributeValue(docGrid, "charSpace") ?? undefined,
  );
  const docGridLinePitchPx = twipsToPx(
    getAttributeValue(docGrid, "linePitch"),
    Number.NaN,
  );

  // w:type — section break type. In OOXML this lives on the sectPr that *ends*
  // a section and describes how the *following* section begins (e.g. a
  // `continuous` type here means the next section flows without a page break).
  // The import driver applies the off-by-one when building EditorSection objects
  // so that `section[i].breakType` describes how section *i* begins.
  const typeElement = getFirstChildByTagNameNS(sectPr, WORD_NS, "type");
  const typeValue = getAttributeValue(typeElement, "val");
  const breakType: SectionProperties["breakType"] =
    typeValue === "continuous" ||
    typeValue === "nextPage" ||
    typeValue === "evenPage" ||
    typeValue === "oddPage" ||
    typeValue === "nextColumn"
      ? typeValue
      : undefined;

  // w:pgNumType — page numbering format/start/chapter. Preserved for
  // round-trip; `start` is intended to seed PAGE-field numbering in a future
  // pass. The `fmt` string is kept verbatim from the OOXML ST_NumberFormat
  // vocabulary so uncommon formats survive round-trip.
  const pgNumType = getFirstChildByTagNameNS(sectPr, WORD_NS, "pgNumType");
  let pageNumbering: EditorPageNumbering | undefined;
  if (pgNumType) {
    const startRaw = getAttributeValue(pgNumType, "start");
    const start = startRaw !== null ? Number.parseInt(startRaw, 10) : undefined;
    const format = getAttributeValue(pgNumType, "fmt") ?? undefined;
    const chapterStyle = getAttributeValue(pgNumType, "chapStyle") ?? undefined;
    const chapterSeparator =
      getAttributeValue(pgNumType, "chapSep") ?? undefined;
    if (
      (start !== undefined && Number.isFinite(start)) ||
      format ||
      chapterStyle ||
      chapterSeparator
    ) {
      pageNumbering = {
        ...(start !== undefined && Number.isFinite(start) ? { start } : {}),
        ...(format ? { format } : {}),
        ...(chapterStyle ? { chapterStyle } : {}),
        ...(chapterSeparator ? { chapterSeparator } : {}),
      };
    }
  }

  // Section-level note overrides (`w:footnotePr` / `w:endnotePr`).
  const footnoteSettings = parseNoteSettings(
    getFirstChildByTagNameNS(sectPr, WORD_NS, "footnotePr"),
  );
  const endnoteSettings = parseNoteSettings(
    getFirstChildByTagNameNS(sectPr, WORD_NS, "endnotePr"),
  );
  const endnotePos = endnoteSettings?.position;
  const endnotePosition =
    endnotePos === "sectEnd" ? ("sectEnd" as const) : undefined;
  const noEndnote = parseOnOffProperty(sectPr, "noEndnote");
  const footnoteColumnsEl = getFirstChildByTagNameNS(
    sectPr,
    WORD15_NS,
    "footnoteColumns",
  );
  const footnoteColumnsRaw = Number.parseInt(
    getAttributeValue(footnoteColumnsEl, "val") ?? "",
    10,
  );
  const footnoteColumns =
    Number.isFinite(footnoteColumnsRaw) &&
    footnoteColumnsRaw >= 1 &&
    footnoteColumnsRaw <= 31
      ? footnoteColumnsRaw
      : undefined;

  // w:lnNumType — line numbering. `countBy` is required to activate numbering:
  // Word (and WordCraft) treat an omitted or zero countBy as line numbering
  // off, not as the schema's numeric default of 1. `restart` defaults to
  // newPage; `start` is the value before the first label (Word shows start + 1).
  const lnNumType = getFirstChildByTagNameNS(sectPr, WORD_NS, "lnNumType");
  let lineNumbering: EditorLineNumbering | undefined;
  if (lnNumType) {
    const countByRaw = getAttributeValue(lnNumType, "countBy");
    const countBy =
      countByRaw === null ? Number.NaN : Number.parseInt(countByRaw, 10);
    if (!Number.isFinite(countBy) || countBy <= 0) {
      lineNumbering = undefined;
    } else {
      const start = Number.parseInt(
        getAttributeValue(lnNumType, "start") ?? "0",
        10,
      );
      const distance = twipsToPx(
        getAttributeValue(lnNumType, "distance"),
        Number.NaN,
      );
      const restartRaw = getAttributeValue(lnNumType, "restart");
      lineNumbering = {
        countBy,
        start: Number.isFinite(start) && start >= 0 ? start : 0,
        ...(Number.isFinite(distance) ? { distance } : {}),
        restart:
          restartRaw === "continuous" || restartRaw === "newSection"
            ? restartRaw
            : "newPage",
      };
    }
  }

  // w:vAlign — vertical justification of page contents (top|center|both|bottom).
  // `top` is the Word default and is normalized away here so the model only
  // carries non-default values (symmetric with export, which omits `top`).
  const vAlignElement = getFirstChildByTagNameNS(sectPr, WORD_NS, "vAlign");
  const vAlignValue = getAttributeValue(vAlignElement, "val");
  const verticalAlignment: EditorSectionVerticalAlign | undefined =
    vAlignValue === "center" ||
    vAlignValue === "both" ||
    vAlignValue === "bottom"
      ? vAlignValue
      : undefined;

  const direction = getAttributeValue(
    getFirstChildByTagNameNS(sectPr, WORD_NS, "textDirection"),
    "val",
  );
  const textDirection =
    direction === "tbLrV" ? direction : parseTextDirection(direction);

  // w:bidi — right-to-left section layout (on/off element).
  const bidi = parseOnOffProperty(sectPr, "bidi");

  // w:paperSrc/@w:val — printer tray (paper source) for the section.
  const paperTray =
    getAttributeValue(
      getFirstChildByTagNameNS(sectPr, WORD_NS, "paperSrc"),
      "val",
    ) ?? undefined;

  // w:formProt — section-level form protection (presence means on).
  const formProtected = parseOnOffProperty(sectPr, "formProt");

  const propertyChange = getFirstChildByTagNameNS(
    sectPr,
    WORD_NS,
    "sectPrChange",
  );
  const revisionMetadata = parseRevisionMetadata(propertyChange);
  const previousSectPr = getFirstChildByTagNameNS(
    propertyChange,
    WORD_NS,
    "sectPr",
  );
  const propertyRevision =
    revisionMetadata && previousSectPr
      ? {
          ...revisionMetadata,
          type: "property" as const,
          previous: sectionPropertiesSnapshot(
            parseSectionProperties(previousSectPr),
            pageSettings,
          ),
        }
      : undefined;

  return {
    pageSettings,
    ...(pageBorder ? { pageBorder } : {}),
    headerRIds,
    footerRIds,
    docGridLinePitchPx:
      Number.isFinite(docGridLinePitchPx) && docGridLinePitchPx > 0
        ? docGridLinePitchPx
        : undefined,
    // Only an explicit grid snaps line height to the pitch. A
    // "default" grid (type omitted) — which Word writes into virtually every
    // document's sectPr as a leftover of the Normal template — must NOT affect
    // Latin line height; treating it as a grid floored every body line to the
    // pitch (e.g. 360 twips = 24px), inflating spacing well beyond Word.
    docGridMode:
      docGridType === "lines" ||
      docGridType === "linesAndChars" ||
      docGridType === "snapToChars"
        ? "explicit"
        : undefined,
    docGridType,
    docGridCharSpace: Number.isSafeInteger(charSpace) ? charSpace : undefined,
    breakType,
    pageNumbering,
    lineNumbering,
    endnotePosition,
    ...(footnoteSettings ? { footnoteSettings } : {}),
    ...(endnoteSettings ? { endnoteSettings } : {}),
    ...(noEndnote !== undefined ? { noEndnote } : {}),
    ...(footnoteColumns !== undefined ? { footnoteColumns } : {}),
    verticalAlignment,
    textDirection,
    bidi,
    ...(paperTray ? { paperTray } : {}),
    ...(formProtected !== undefined ? { formProtected } : {}),
    propertyRevision,
  };
}

export function parsePageSettings(
  body: XmlElement | undefined,
): EditorPageSettings | undefined {
  if (!body) {
    return undefined;
  }

  const sectionProperties = getFirstChildByTagNameNS(body, WORD_NS, "sectPr");
  if (!sectionProperties) {
    return undefined;
  }

  const pageSize = getFirstChildByTagNameNS(sectionProperties, WORD_NS, "pgSz");
  const pageMargins = getFirstChildByTagNameNS(
    sectionProperties,
    WORD_NS,
    "pgMar",
  );
  const columns = parseColumns(sectionProperties);
  if (!pageSize && !pageMargins && !columns) {
    return undefined;
  }

  const width = twipsToPx(getAttributeValue(pageSize, "w"), 816);
  const height = twipsToPx(getAttributeValue(pageSize, "h"), 1056);
  const orientationValue = getAttributeValue(pageSize, "orient");

  return {
    width,
    height,
    orientation:
      orientationValue === "landscape"
        ? "landscape"
        : orientationValue === "portrait"
          ? "portrait"
          : width > height
            ? "landscape"
            : "portrait",
    margins: {
      top: twipsToExactPx(getAttributeValue(pageMargins, "top"), 96),
      right: twipsToExactPx(getAttributeValue(pageMargins, "right"), 96),
      bottom: twipsToExactPx(getAttributeValue(pageMargins, "bottom"), 96),
      left: twipsToExactPx(getAttributeValue(pageMargins, "left"), 96),
      header: twipsToExactPx(getAttributeValue(pageMargins, "header"), 48),
      footer: twipsToExactPx(getAttributeValue(pageMargins, "footer"), 48),
      gutter: twipsToExactPx(getAttributeValue(pageMargins, "gutter"), 0),
    },
    ...(columns ? { columns } : {}),
  };
}

export function getParagraphMaxFontSize(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
): number {
  const paragraphTextStyle = resolveEffectiveTextStyleForParagraph(
    undefined,
    paragraph.style?.styleId,
    styles,
  );

  return paragraph.runs.reduce((maxFontSize, run): number => {
    const runTextStyle = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      styles,
    );
    return Math.max(maxFontSize, runTextStyle.fontSize ?? maxFontSize);
  }, paragraphTextStyle.fontSize ?? DEFAULT_FONT_SIZE_PX);
}

export function applyDocGridLinePitch(
  blocks: EditorBlockNode[],
  props: SectionProperties,
  settings: DocxSettings,
): void {
  const { docGridLinePitchPx, docGridMode, docGridType, docGridCharSpace } =
    props;
  if (!docGridLinePitchPx || !docGridMode) {
    return;
  }

  for (const block of blocks) {
    if (block.type === "paragraph") {
      const isHeading =
        block.style?.styleId && /heading/i.test(block.style.styleId);
      if (
        (block.style?.lineRule ?? "auto") === "auto" &&
        block.style?.snapToGrid !== false &&
        !isHeading
      ) {
        block.style = {
          ...(block.style ?? {}),
          lineGridPitch: docGridLinePitchPx,
          lineGridType: docGridType as EditorParagraphStyle["lineGridType"],
          ...(docGridCharSpace !== undefined
            ? { gridCharSpace: docGridCharSpace }
            : {}),
        };
      }
      continue;
    }

    if (settings.adjustLineHeightInTable) {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          applyDocGridLinePitch(cell.blocks, props, settings);
        }
      }
    }
  }
}
