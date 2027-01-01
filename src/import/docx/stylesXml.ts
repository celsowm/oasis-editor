import { DOMParser } from "@xmldom/xmldom";
import { identifyImportedBuiltinStyle } from "@/core/model/builtinStyles.js";
import type {
  EditorLatentStyles,
  EditorLsdException,
  EditorNamedStyle,
  EditorParagraphStyle,
  EditorTableConditionalFormat,
  EditorTableStyle,
} from "@/core/model.js";
import {
  WORD_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
  isWordTrue,
  parseOnOffProperty,
} from "./xmlHelpers.js";
import { type DocxImportTheme } from "./theme.js";
import { parseRunStyle } from "./runStyle.js";
import {
  listForStyleNumbering,
  parseParagraphList,
  type NumberingMaps,
} from "./numbering.js";
import {
  parseParagraphStyle,
  withDocxImplicitSingleLineHeight,
} from "./paragraphStyle.js";
import { mergeStyles, emptyOrUndefined, parseShdFill } from "./styleUtils.js";
import { parseDocxBoxBorders } from "./borders.js";
import {
  parseTableCellStyle,
  parseTableRowStyle,
  parseTableStyle,
} from "./tableProperties.js";

export function parseImportedStyles(
  stylesXml: string | null,
  theme: DocxImportTheme,
  numberingMaps?: NumberingMaps,
): Record<string, EditorNamedStyle> | undefined {
  if (!stylesXml) {
    return undefined;
  }

  const document = new DOMParser().parseFromString(
    stylesXml,
    "application/xml",
  );
  const root = document.documentElement;
  if (!root) {
    return undefined;
  }

  const docDefaults = getFirstChildByTagNameNS(root, WORD_NS, "docDefaults");
  const pPrDefault = getFirstChildByTagNameNS(
    getFirstChildByTagNameNS(docDefaults, WORD_NS, "pPrDefault"),
    WORD_NS,
    "pPr",
  );
  const rPrDefault = getFirstChildByTagNameNS(
    getFirstChildByTagNameNS(docDefaults, WORD_NS, "rPrDefault"),
    WORD_NS,
    "rPr",
  );
  // The docx's docDefaults establish the authoritative paragraph baseline.
  // OOXML's true default for before/after spacing is 0 (a Word doc that wants
  // 8pt sets it explicitly on a style). Pin them to 0 here so oasis's
  // blank-document default (DEFAULT_PARAGRAPH_STYLE.spacingAfter = 8px) does not
  // leak into every imported paragraph and inflate pagination.
  const defaultParagraphStyle = {
    spacingBefore: 0,
    spacingAfter: 0,
    ...withDocxImplicitSingleLineHeight(
      parseParagraphStyle(pPrDefault, theme.colors),
    ),
  };
  const defaultTextStyle = parseRunStyle(rPrDefault, theme);
  const styles: Record<string, EditorNamedStyle> = {};
  let defaultParagraphStyleId: string | undefined;

  for (const styleElement of getChildrenByTagNameNS(root, WORD_NS, "style")) {
    const id = getAttributeValue(styleElement, "styleId");
    const type = getAttributeValue(styleElement, "type");
    if (
      !id ||
      (type !== "paragraph" && type !== "character" && type !== "table")
    ) {
      continue;
    }

    const name =
      getAttributeValue(
        getFirstChildByTagNameNS(styleElement, WORD_NS, "name"),
        "val",
      ) ?? id;
    const customAttr = getAttributeValue(styleElement, "customStyle");
    const customStyle = customAttr == null ? undefined : isWordTrue(customAttr);
    const builtinStyle = identifyImportedBuiltinStyle({
      id,
      name,
      type,
      customStyle,
    });
    const basedOn =
      getAttributeValue(
        getFirstChildByTagNameNS(styleElement, WORD_NS, "basedOn"),
        "val",
      ) ?? undefined;
    const nextStyle =
      getAttributeValue(
        getFirstChildByTagNameNS(styleElement, WORD_NS, "next"),
        "val",
      ) ?? undefined;
    const linkedStyle =
      getAttributeValue(
        getFirstChildByTagNameNS(styleElement, WORD_NS, "link"),
        "val",
      ) ?? undefined;
    const qFormat = parseOnOffProperty(styleElement, "qFormat");
    const semiHidden = parseOnOffProperty(styleElement, "semiHidden");
    const unhideWhenUsed = parseOnOffProperty(styleElement, "unhideWhenUsed");
    const locked = parseOnOffProperty(styleElement, "locked");
    const rawUiPriority = getAttributeValue(
      getFirstChildByTagNameNS(styleElement, WORD_NS, "uiPriority"),
      "val",
    );
    const parsedUiPriority =
      rawUiPriority === null ? NaN : Number(rawUiPriority);
    const uiPriority =
      Number.isInteger(parsedUiPriority) && parsedUiPriority >= 0
        ? parsedUiPriority
        : undefined;
    const paragraphStyle =
      parseParagraphStyle(
        getFirstChildByTagNameNS(styleElement, WORD_NS, "pPr"),
        theme.colors,
      ) ?? {};
    // A paragraph style can make list items without any direct w:numPr on the
    // paragraph. Resolve it without consuming the instance's start override.
    if (
      numberingMaps &&
      type === "paragraph" &&
      !paragraphStyle.list &&
      !paragraphStyle.suppressNumbering
    ) {
      const pPr = getFirstChildByTagNameNS(styleElement, WORD_NS, "pPr");
      const listResult = parseParagraphList(pPr, numberingMaps, {
        trackInstance: false,
        implicitStyleNumbering: false,
        styleId: id,
      });
      if (listResult) paragraphStyle.list = listResult.list;
    }
    // `w:lvl/w:pStyle` and `w:styleLink` make the style itself a list style
    // even when it has no `w:numPr` of its own.
    if (
      numberingMaps &&
      type === "paragraph" &&
      !paragraphStyle.list &&
      !paragraphStyle.suppressNumbering
    ) {
      const linked = listForStyleNumbering(id, numberingMaps);
      if (linked) paragraphStyle.list = linked.list;
    }

    const textStyle = parseRunStyle(
      getFirstChildByTagNameNS(styleElement, WORD_NS, "rPr"),
      theme,
    );

    let tableStyle: EditorTableStyle | undefined;
    if (type === "table") {
      const tblPr = getFirstChildByTagNameNS(styleElement, WORD_NS, "tblPr");
      const parseBandSize = (localName: string): number | undefined => {
        const raw = getAttributeValue(
          getFirstChildByTagNameNS(tblPr, WORD_NS, localName),
          "val",
        );
        const parsed = raw ? Number(raw) : Number.NaN;
        return Number.isFinite(parsed) && parsed > 0
          ? Math.floor(parsed)
          : undefined;
      };
      const rowBandSize = parseBandSize("tblStyleRowBandSize");
      const colBandSize = parseBandSize("tblStyleColBandSize");
      const conditionalFormats: Record<string, EditorTableConditionalFormat> =
        {};
      for (const tblStylePr of getChildrenByTagNameNS(
        styleElement,
        WORD_NS,
        "tblStylePr",
      )) {
        const condType = getAttributeValue(tblStylePr, "type");
        if (!condType) continue;
        const tcPr = getFirstChildByTagNameNS(tblStylePr, WORD_NS, "tcPr");
        const conditionalCellStyle = parseTableCellStyle(
          tcPr,
          undefined,
          theme.colors,
        );
        const conditionalTableStyle = parseTableStyle(
          getFirstChildByTagNameNS(tblStylePr, WORD_NS, "tblPr"),
        );
        const shd = getFirstChildByTagNameNS(tcPr, WORD_NS, "shd");
        const fill = parseShdFill(shd, theme.colors);
        const condTextStyle = parseRunStyle(
          getFirstChildByTagNameNS(tblStylePr, WORD_NS, "rPr"),
          theme,
        );
        const condBorders = emptyOrUndefined(
          parseDocxBoxBorders(
            getFirstChildByTagNameNS(tcPr, WORD_NS, "tcBorders"),
          ),
        );
        const condParagraphStyle = parseParagraphStyle(
          getFirstChildByTagNameNS(tblStylePr, WORD_NS, "pPr"),
          theme.colors,
        );
        const condRowStyle = parseTableRowStyle(
          getFirstChildByTagNameNS(tblStylePr, WORD_NS, "trPr"),
        );
        if (
          fill ||
          condTextStyle ||
          condBorders ||
          condParagraphStyle ||
          condRowStyle ||
          conditionalCellStyle ||
          conditionalTableStyle
        ) {
          conditionalFormats[condType] = {
            ...(fill ? { shading: fill } : {}),
            ...(condTextStyle ? { textStyle: condTextStyle } : {}),
            ...(condBorders ? { borders: condBorders } : {}),
            ...(condParagraphStyle
              ? { paragraphStyle: condParagraphStyle }
              : {}),
            ...(condRowStyle ? { rowStyle: condRowStyle } : {}),
            ...(conditionalCellStyle
              ? { cellStyle: conditionalCellStyle }
              : {}),
            ...(conditionalTableStyle
              ? { tableStyle: conditionalTableStyle }
              : {}),
          };
        }
      }
      tableStyle = {
        ...(parseTableStyle(tblPr, id) ?? { styleId: id }),
        ...(rowBandSize !== undefined ? { rowBandSize } : {}),
        ...(colBandSize !== undefined ? { colBandSize } : {}),
        ...(Object.keys(conditionalFormats).length > 0
          ? { conditionalFormats }
          : {}),
      };
    }

    const isDefaultParagraph =
      type === "paragraph" &&
      isWordTrue(getAttributeValue(styleElement, "default"));

    if (isDefaultParagraph) {
      defaultParagraphStyleId = id;
    }

    styles[id] = {
      id,
      name,
      type,
      ...(builtinStyle ? { builtinStyle } : {}),
      ...(customStyle !== undefined ? { customStyle } : {}),
      isDefault: isWordTrue(getAttributeValue(styleElement, "default")),
      basedOn,
      nextStyle,
      ...(linkedStyle !== undefined ? { linkedStyle } : {}),
      qFormat,
      uiPriority,
      semiHidden,
      unhideWhenUsed,
      ...(locked !== undefined ? { locked } : {}),
      ...(isDefaultParagraph
        ? {
            docDefaultParagraphKeys: (
              Object.keys(
                defaultParagraphStyle,
              ) as (keyof EditorParagraphStyle)[]
            ).filter((key) => !(key in paragraphStyle)),
            ...(defaultTextStyle
              ? {
                  docDefaultTextKeys: (
                    Object.keys(
                      defaultTextStyle,
                    ) as (keyof typeof defaultTextStyle)[]
                  ).filter((key) => !(key in (textStyle ?? {}))),
                }
              : {}),
          }
        : {}),
      paragraphStyle:
        type === "paragraph" && isDefaultParagraph
          ? mergeStyles(defaultParagraphStyle, paragraphStyle)
          : paragraphStyle,
      textStyle:
        type === "paragraph" && isDefaultParagraph
          ? mergeStyles(defaultTextStyle, textStyle)
          : textStyle,
      tableStyle,
    };
  }

  // List membership follows w:basedOn. A cycle is ignored rather than followed
  // indefinitely, and an explicit style-level numPr always wins.
  for (const style of Object.values(styles)) {
    let baseId = style.basedOn;
    const seen = new Set<string>([style.id]);
    while (baseId && !seen.has(baseId)) {
      seen.add(baseId);
      const base = styles[baseId];
      if (
        !base ||
        style.paragraphStyle?.suppressNumbering ||
        base.paragraphStyle?.suppressNumbering
      )
        break;
      if (!style.paragraphStyle?.list && base.paragraphStyle?.list) {
        (style.paragraphStyle ??= {}).list = { ...base.paragraphStyle.list };
      }
      baseId = base.basedOn;
    }
  }

  if (defaultParagraphStyleId && styles[defaultParagraphStyleId]) {
    return styles;
  }

  if (defaultParagraphStyle || defaultTextStyle) {
    styles.Normal = {
      id: "Normal",
      name: "Normal",
      type: "paragraph",
      builtinStyle: "normal",
      docDefaultParagraphKeys: Object.keys(
        defaultParagraphStyle,
      ) as (keyof EditorParagraphStyle)[],
      ...(defaultTextStyle
        ? {
            docDefaultTextKeys: Object.keys(
              defaultTextStyle,
            ) as (keyof typeof defaultTextStyle)[],
          }
        : {}),
      paragraphStyle: defaultParagraphStyle,
      textStyle: defaultTextStyle,
    };
  }

  return emptyOrUndefined(styles);
}

/** `w:latentStyles`: document-level latent style definitions and defaults. */
export function parseLatentStyles(
  stylesXml: string | null,
): EditorLatentStyles | undefined {
  if (!stylesXml) {
    return undefined;
  }
  const document = new DOMParser().parseFromString(
    stylesXml,
    "application/xml",
  );
  const root = document.documentElement;
  if (!root) {
    return undefined;
  }
  const latentStyles = getFirstChildByTagNameNS(root, WORD_NS, "latentStyles");
  if (!latentStyles) {
    return undefined;
  }
  const result: EditorLatentStyles = {};
  const defaultState = getAttributeValue(latentStyles, "defaultState");
  if (defaultState !== null && defaultState !== undefined) {
    result.defaultState = isWordTrue(defaultState);
  }
  const defUIPriority = getAttributeValue(latentStyles, "defUIPriority");
  if (defUIPriority !== null && defUIPriority !== undefined) {
    const parsed = Number(defUIPriority);
    if (Number.isFinite(parsed)) {
      result.defUIPriority = parsed;
    }
  }
  const defSemiHidden = getAttributeValue(latentStyles, "defSemiHidden");
  if (defSemiHidden !== null && defSemiHidden !== undefined) {
    result.defSemiHidden = isWordTrue(defSemiHidden);
  }
  const defUnhideWhenUsed = getAttributeValue(
    latentStyles,
    "defUnhideWhenUsed",
  );
  if (defUnhideWhenUsed !== null && defUnhideWhenUsed !== undefined) {
    result.defUnhideWhenUsed = isWordTrue(defUnhideWhenUsed);
  }
  const defQFormat = getAttributeValue(latentStyles, "defQFormat");
  if (defQFormat !== null && defQFormat !== undefined) {
    result.defQFormat = isWordTrue(defQFormat);
  }
  const count = getAttributeValue(latentStyles, "count");
  if (count !== null && count !== undefined) {
    const parsed = Number(count);
    if (Number.isFinite(parsed)) {
      result.count = parsed;
    }
  }
  const defLockedState = getAttributeValue(latentStyles, "defLockedState");
  if (defLockedState !== null && defLockedState !== undefined) {
    result.defLockedState = isWordTrue(defLockedState);
  }
  const exceptions: EditorLsdException[] = [];
  for (const child of getChildrenByTagNameNS(
    latentStyles,
    WORD_NS,
    "lsdException",
  )) {
    const name = getAttributeValue(child, "name");
    if (!name) {
      continue;
    }
    const exception: EditorLsdException = { name };
    const locked = getAttributeValue(child, "locked");
    if (locked !== null && locked !== undefined) {
      exception.locked = isWordTrue(locked);
    }
    const priority = getAttributeValue(child, "priority");
    if (priority !== null && priority !== undefined) {
      const parsed = Number(priority);
      if (Number.isFinite(parsed)) {
        exception.priority = parsed;
      }
    }
    const semiHidden = getAttributeValue(child, "semiHidden");
    if (semiHidden !== null && semiHidden !== undefined) {
      exception.semiHidden = isWordTrue(semiHidden);
    }
    const unhideWhenUsed = getAttributeValue(child, "unhideWhenUsed");
    if (unhideWhenUsed !== null && unhideWhenUsed !== undefined) {
      exception.unhideWhenUsed = isWordTrue(unhideWhenUsed);
    }
    const qFormat = getAttributeValue(child, "qFormat");
    if (qFormat !== null && qFormat !== undefined) {
      exception.qFormat = isWordTrue(qFormat);
    }
    exceptions.push(exception);
  }
  if (exceptions.length > 0) {
    result.exceptions = exceptions;
  }
  return result;
}
