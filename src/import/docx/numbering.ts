import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorNumberingRevision,
  EditorParagraphListStyle,
  EditorPictureBullet,
  EditorTextStyle,
} from "@/core/model.js";
import {
  WORD_NS,
  WORD15_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
} from "./xmlHelpers.js";
import {
  halfPointsToPx,
  normalizeImportedHexColor,
  twipsToPx,
} from "./units.js";
import { setEditorListOoxmlNumberingMetadata } from "@/ooxml/word/numberingMetadata.js";
import {
  isDeterministicNumberFormat,
  needsLocaleNumberFormat,
} from "@/ooxml/word/numberFormat.js";
import {
  parsePictureBullets,
  type ParsedPictureBullet,
} from "@/ooxml/word/pictureBullets.js";
import { parseRevisionMetadata } from "./revisionMetadata.js";

type ListFormat = NonNullable<EditorParagraphListStyle["format"]>;

interface NumberingLevel {
  kind?: EditorParagraphListStyle["kind"];
  format?: ListFormat;
  rawFormat?: string;
  suffix?: EditorParagraphListStyle["suffix"];
  startAt?: number;
  hasExplicitStart?: boolean;
  levelText?: string;
  nullText?: boolean;
  alignment?: EditorParagraphListStyle["alignment"];
  legal?: boolean;
  bulletGlyph?: string;
  bulletFont?: string;
  labelStyle?: EditorTextStyle;
  restartAfterLevel?: number;
  paragraphStyleId?: string;
  levelPictureId?: string;
  indent?: { left?: number; hanging?: number };
}

export interface NumberingMaps {
  abstractLevels: Map<string, NumberingLevel>;
  numOverrideLevels: Map<string, NumberingLevel>;
  numStartOverrides: Map<string, number>;
  numToAbstractId: Map<string, string>;
  abstractStyleLinks: Map<
    string,
    { numStyleLink?: string; styleLink?: string }
  >;
  /**
   * `w:numStyleLink` indirection: the linked numbering style carries the real
   * `w:numPr`, so an abstract definition may borrow another abstract's levels.
   */
  abstractAliases: Map<string, string>;
  restartAfterBreak: Set<string>;
  /**
   * Paragraph style → numbering reference. Filled from `w:lvl/w:pStyle` and
   * `w:abstractNum/w:styleLink`, so a paragraph that only names a style still
   * receives the list Word would apply.
   */
  styleNumbering: Map<string, { numId: string; ilvl: number }>;
  /**
   * `w:style/w:pPr/w:numPr` references (including `w:basedOn` inheritance),
   * used only to resolve level-only paragraph overrides.
   */
  styleNumPrReferences: Map<string, { numId: string; ilvl: number }>;
  /** `w:abstractNum/w:multiLevelType/@w:val` per abstract definition. */
  abstractMultiLevelType: Map<
    string,
    "singleLevel" | "multilevel" | "hybridMultilevel"
  >;
  /** `w:abstractNum/w:nsid/@w:val` per abstract definition. */
  abstractNsid: Map<string, string>;
  /** `w:abstractNum/w:tmpl/@w:val` per abstract definition. */
  abstractTmpl: Map<string, string>;
  /** Raw picture bullet definitions by `w:numPicBulletId`. */
  parsedPictureBullets: Map<string, ParsedPictureBullet>;
  /** Asset-resolved picture bullets, filled by the DOCX importer. */
  pictureBullets: Map<string, EditorPictureBullet>;
  seenInstances: Set<string>;
}

function isXmlTrue(value: string | null | undefined): boolean {
  return value == null || value === "1" || value === "true" || value === "on";
}

function parseOptionalInteger(element: XmlElement | null): number | undefined {
  const raw = getAttributeValue(element, "val");
  if (raw == null) {
    return undefined;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : undefined;
}

function parseSourceNumberingId(
  raw: string | undefined,
  minimum: number,
): number | undefined {
  if (!raw || !/^\d+$/.test(raw)) {
    return undefined;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) && value >= minimum ? value : undefined;
}

function parseLevel(level: XmlElement): NumberingLevel {
  const result: NumberingLevel = {};
  const formatRaw = getAttributeValue(
    getFirstChildByTagNameNS(level, WORD_NS, "numFmt"),
    "val",
  );
  if (formatRaw) {
    result.kind = formatRaw === "bullet" ? "bullet" : "ordered";
    // Model only formats Oasis can actually render. Counting systems and
    // unknown spellings stay solely in rawFormat/metadata and are re-emitted
    // verbatim — preservation is not a claim of rendering support.
    result.format =
      isDeterministicNumberFormat(formatRaw) ||
      needsLocaleNumberFormat(formatRaw)
        ? (formatRaw as ListFormat)
        : undefined;
    result.rawFormat = formatRaw;
  }
  const suffix = getAttributeValue(
    getFirstChildByTagNameNS(level, WORD_NS, "suff"),
    "val",
  );
  if (suffix === "tab" || suffix === "space" || suffix === "nothing") {
    result.suffix = suffix;
  }
  const startElement = getFirstChildByTagNameNS(level, WORD_NS, "start");
  const startAt = parseOptionalInteger(startElement);
  if (startElement) {
    result.hasExplicitStart = true;
  }
  if (startAt !== undefined) {
    result.startAt = startAt;
  }
  const levelTextElement = getFirstChildByTagNameNS(level, WORD_NS, "lvlText");
  result.levelText = getAttributeValue(levelTextElement, "val") ?? undefined;
  const nullAttribute = getAttributeValue(levelTextElement, "null");
  if (nullAttribute != null && isXmlTrue(nullAttribute)) {
    result.nullText = true;
  }
  const alignment = getAttributeValue(
    getFirstChildByTagNameNS(level, WORD_NS, "lvlJc"),
    "val",
  );
  if (alignment === "left" || alignment === "center" || alignment === "right") {
    result.alignment = alignment;
  }
  const legal = getFirstChildByTagNameNS(level, WORD_NS, "isLgl");
  if (legal) result.legal = isXmlTrue(getAttributeValue(legal, "val"));

  const restartAfterLevel = parseOptionalInteger(
    getFirstChildByTagNameNS(level, WORD_NS, "lvlRestart"),
  );
  if (restartAfterLevel !== undefined) {
    result.restartAfterLevel = restartAfterLevel;
  }
  result.paragraphStyleId =
    getAttributeValue(
      getFirstChildByTagNameNS(level, WORD_NS, "pStyle"),
      "val",
    ) ?? undefined;
  result.levelPictureId =
    getAttributeValue(
      getFirstChildByTagNameNS(level, WORD_NS, "lvlPicBulletId"),
      "val",
    ) ?? undefined;

  if (result.kind === "bullet" && result.levelText) {
    result.bulletGlyph = result.levelText;
  }
  const rPr = getFirstChildByTagNameNS(level, WORD_NS, "rPr");
  const rFonts = getFirstChildByTagNameNS(rPr, WORD_NS, "rFonts");
  result.bulletFont =
    getAttributeValue(rFonts, "ascii") ??
    getAttributeValue(rFonts, "hAnsi") ??
    undefined;
  const labelStyle: EditorTextStyle = {};
  if (result.bulletFont) labelStyle.fontFamily = result.bulletFont;
  const readToggle = (localName: string): boolean | undefined => {
    const el = getFirstChildByTagNameNS(rPr, WORD_NS, localName);
    if (!el) return undefined;
    return isXmlTrue(getAttributeValue(el, "val"));
  };
  const bold = readToggle("b");
  if (bold !== undefined) labelStyle.bold = bold;
  const italic = readToggle("i");
  if (italic !== undefined) labelStyle.italic = italic;
  const underlineEl = getFirstChildByTagNameNS(rPr, WORD_NS, "u");
  if (underlineEl) {
    const val = getAttributeValue(underlineEl, "val");
    labelStyle.underline = val !== "none";
  }
  const color = normalizeImportedHexColor(
    getAttributeValue(getFirstChildByTagNameNS(rPr, WORD_NS, "color"), "val"),
  );
  if (color) labelStyle.color = color;
  const fontSize = halfPointsToPx(
    getAttributeValue(getFirstChildByTagNameNS(rPr, WORD_NS, "sz"), "val"),
  );
  if (fontSize !== null) labelStyle.fontSize = fontSize;
  if (Object.keys(labelStyle).length > 0) result.labelStyle = labelStyle;

  const pPr = getFirstChildByTagNameNS(level, WORD_NS, "pPr");
  const ind = getFirstChildByTagNameNS(pPr, WORD_NS, "ind");
  if (ind) {
    const leftRaw =
      getAttributeValue(ind, "left") ?? getAttributeValue(ind, "start");
    const hangingRaw = getAttributeValue(ind, "hanging");
    const left = leftRaw != null ? twipsToPx(leftRaw, 0) : undefined;
    const hanging = hangingRaw != null ? twipsToPx(hangingRaw, 0) : undefined;
    if (left !== undefined || hanging !== undefined)
      result.indent = { left, hanging };
  }
  if (!result.indent) {
    // `w:legacy` carries the indentation used by pre-2007 documents when the
    // modern `w:ind` is absent.
    const legacy = getFirstChildByTagNameNS(level, WORD_NS, "legacy");
    const legacyIndent = getAttributeValue(
      getFirstChildByTagNameNS(legacy, WORD_NS, "legacyIndent"),
      "val",
    );
    if (legacyIndent != null) {
      result.indent = { left: twipsToPx(legacyIndent, 0) };
    }
  }
  return result;
}

function parseStyleNumberingReferences(stylesXml: string | null | undefined): {
  references: Map<string, { numId: string; ilvl: number }>;
  basedOnById: Map<string, string>;
} {
  const references = new Map<string, { numId: string; ilvl: number }>();
  const basedOnById = new Map<string, string>();
  if (!stylesXml) return { references, basedOnById };
  const document = new DOMParser().parseFromString(
    stylesXml,
    "application/xml",
  );
  const root = document.documentElement;
  if (!root) return { references, basedOnById };
  for (const style of getChildrenByTagNameNS(root, WORD_NS, "style")) {
    const styleId = getAttributeValue(style, "styleId");
    if (!styleId) continue;
    const basedOn = getAttributeValue(
      getFirstChildByTagNameNS(style, WORD_NS, "basedOn"),
      "val",
    );
    if (basedOn) basedOnById.set(styleId, basedOn);
    const numPr = getFirstChildByTagNameNS(
      getFirstChildByTagNameNS(style, WORD_NS, "pPr"),
      WORD_NS,
      "numPr",
    );
    const numId = getAttributeValue(
      getFirstChildByTagNameNS(numPr, WORD_NS, "numId"),
      "val",
    );
    if (!numId) continue;
    const rawLevel = getAttributeValue(
      getFirstChildByTagNameNS(numPr, WORD_NS, "ilvl"),
      "val",
    );
    const parsedLevel = rawLevel ? Number.parseInt(rawLevel, 10) : 0;
    references.set(styleId, {
      numId,
      ilvl: Number.isFinite(parsedLevel) ? Math.max(0, parsedLevel) : 0,
    });
  }
  // A derived paragraph style inherits its base style's list reference unless
  // it declares its own `w:numPr` (including `w:numId="0"` cancellation).
  for (const styleId of basedOnById.keys()) {
    if (references.has(styleId)) continue;
    let baseId = basedOnById.get(styleId);
    const seen = new Set<string>([styleId]);
    while (baseId && !seen.has(baseId)) {
      seen.add(baseId);
      const inherited = references.get(baseId);
      if (inherited) {
        references.set(styleId, { ...inherited });
        break;
      }
      baseId = basedOnById.get(baseId);
    }
  }
  return { references, basedOnById };
}

function smallestNumId(values: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestValue = Number.POSITIVE_INFINITY;
  for (const value of values) {
    const numeric = Number.parseInt(value, 10);
    const rank = Number.isFinite(numeric) ? numeric : Number.MAX_SAFE_INTEGER;
    if (best === undefined || rank < bestValue) {
      best = value;
      bestValue = rank;
    }
  }
  return best;
}

export function parseNumbering(
  numberingXml: string | null,
  stylesXml?: string | null,
): NumberingMaps {
  const maps: NumberingMaps = {
    abstractLevels: new Map(),
    numOverrideLevels: new Map(),
    numStartOverrides: new Map(),
    numToAbstractId: new Map(),
    abstractStyleLinks: new Map(),
    abstractAliases: new Map(),
    restartAfterBreak: new Set(),
    styleNumbering: new Map(),
    styleNumPrReferences: new Map(),
    abstractMultiLevelType: new Map(),
    abstractNsid: new Map(),
    abstractTmpl: new Map(),
    parsedPictureBullets: new Map(),
    pictureBullets: new Map(),
    seenInstances: new Set(),
  };
  if (!numberingXml) return maps;

  const document = new DOMParser().parseFromString(
    numberingXml,
    "application/xml",
  );
  const numbering = document.documentElement;
  if (!numbering) return maps;
  for (const [id, bullet] of parsePictureBullets(numbering)) {
    maps.parsedPictureBullets.set(id, bullet);
  }

  for (const abstractNum of Array.from(
    numbering.getElementsByTagNameNS(WORD_NS, "abstractNum"),
  )) {
    const abstractId = getAttributeValue(abstractNum, "abstractNumId");
    if (!abstractId) continue;
    if (
      ["1", "on", "true"].includes(
        abstractNum.getAttributeNS(WORD15_NS, "restartNumberingAfterBreak") ??
          "",
      )
    ) {
      maps.restartAfterBreak.add(abstractId);
    }
    const multiLevelType = getAttributeValue(
      getFirstChildByTagNameNS(abstractNum, WORD_NS, "multiLevelType"),
      "val",
    );
    if (
      multiLevelType === "singleLevel" ||
      multiLevelType === "multilevel" ||
      multiLevelType === "hybridMultilevel"
    ) {
      maps.abstractMultiLevelType.set(abstractId, multiLevelType);
    }
    const nsid = getAttributeValue(
      getFirstChildByTagNameNS(abstractNum, WORD_NS, "nsid"),
      "val",
    );
    if (nsid) maps.abstractNsid.set(abstractId, nsid);
    const tmpl = getAttributeValue(
      getFirstChildByTagNameNS(abstractNum, WORD_NS, "tmpl"),
      "val",
    );
    if (tmpl) maps.abstractTmpl.set(abstractId, tmpl);
    const numStyleLink = getAttributeValue(
      getFirstChildByTagNameNS(abstractNum, WORD_NS, "numStyleLink"),
      "val",
    );
    const styleLink = getAttributeValue(
      getFirstChildByTagNameNS(abstractNum, WORD_NS, "styleLink"),
      "val",
    );
    if (numStyleLink || styleLink) {
      maps.abstractStyleLinks.set(abstractId, {
        ...(numStyleLink ? { numStyleLink } : {}),
        ...(styleLink ? { styleLink } : {}),
      });
    }
    for (const level of getChildrenByTagNameNS(abstractNum, WORD_NS, "lvl")) {
      const ilvl = getAttributeValue(level, "ilvl") ?? "0";
      maps.abstractLevels.set(`${abstractId}:${ilvl}`, parseLevel(level));
    }
  }

  for (const num of Array.from(
    numbering.getElementsByTagNameNS(WORD_NS, "num"),
  )) {
    const numId = getAttributeValue(num, "numId");
    const abstractId = getAttributeValue(
      getFirstChildByTagNameNS(num, WORD_NS, "abstractNumId"),
      "val",
    );
    if (!numId || !abstractId) continue;
    maps.numToAbstractId.set(numId, abstractId);
    for (const override of getChildrenByTagNameNS(
      num,
      WORD_NS,
      "lvlOverride",
    )) {
      const ilvl = getAttributeValue(override, "ilvl") ?? "0";
      const overrideLevel = getFirstChildByTagNameNS(override, WORD_NS, "lvl");
      if (overrideLevel) {
        maps.numOverrideLevels.set(
          `${numId}:${ilvl}`,
          parseLevel(overrideLevel),
        );
      }
      const startAt = parseOptionalInteger(
        getFirstChildByTagNameNS(override, WORD_NS, "startOverride"),
      );
      if (startAt !== undefined) {
        maps.numStartOverrides.set(`${numId}:${ilvl}`, startAt);
      }
    }
  }

  const { references: styleReferences, basedOnById } =
    parseStyleNumberingReferences(stylesXml);
  for (const [styleId, reference] of styleReferences) {
    maps.styleNumPrReferences.set(styleId, reference);
  }
  const numIdsByAbstract = new Map<string, string[]>();
  for (const [numId, abstractId] of maps.numToAbstractId) {
    const list = numIdsByAbstract.get(abstractId) ?? [];
    list.push(numId);
    numIdsByAbstract.set(abstractId, list);
  }

  const resolveAbstract = (abstractId: string): string => {
    let current = abstractId;
    const seen = new Set<string>([current]);
    while (maps.abstractAliases.has(current)) {
      const next = maps.abstractAliases.get(current);
      if (!next || seen.has(next)) break;
      seen.add(next);
      current = next;
    }
    return current;
  };

  const wouldCreateAliasCycle = (
    abstractId: string,
    targetAbstractId: string,
  ): boolean => {
    let current: string | undefined = targetAbstractId;
    const seen = new Set<string>([abstractId]);
    while (current) {
      if (seen.has(current)) return true;
      seen.add(current);
      current = maps.abstractAliases.get(current);
    }
    return false;
  };

  // `w:numStyleLink` borrows the linked numbering style's list definition.
  // The target style may declare `w:numPr` itself, inherit it through
  // `w:basedOn`, or receive it from `w:styleLink`/`w:lvl/w:pStyle`. Resolve
  // these links together to a fixed point so chains and cycles stay stable.
  const styleReferenceFor = (
    styleId: string,
  ): { numId: string; ilvl: number } | undefined => {
    const direct = styleReferences.get(styleId);
    if (direct) return direct;
    const linked = maps.styleNumbering.get(styleId);
    if (linked) return linked;
    let baseId = basedOnById.get(styleId);
    const seen = new Set<string>([styleId]);
    while (baseId && !seen.has(baseId)) {
      seen.add(baseId);
      const inherited =
        styleReferences.get(baseId) ?? maps.styleNumbering.get(baseId);
      if (inherited) return inherited;
      baseId = basedOnById.get(baseId);
    }
    return undefined;
  };

  const numberStyleIds = new Set<string>(basedOnById.keys());
  for (const styleId of styleReferences.keys()) numberStyleIds.add(styleId);
  for (const links of maps.abstractStyleLinks.values()) {
    if (links.styleLink) numberStyleIds.add(links.styleLink);
    if (links.numStyleLink) numberStyleIds.add(links.numStyleLink);
  }
  for (const level of maps.abstractLevels.values()) {
    if (level.paragraphStyleId) numberStyleIds.add(level.paragraphStyleId);
  }

  for (let pass = 0; pass < 16; pass += 1) {
    let changed = false;
    for (const [abstractId, links] of maps.abstractStyleLinks) {
      if (!links.numStyleLink) continue;
      const reference = styleReferenceFor(links.numStyleLink);
      const targetAbstract =
        reference && reference.numId !== "0"
          ? maps.numToAbstractId.get(reference.numId)
          : undefined;
      if (
        !targetAbstract ||
        targetAbstract === abstractId ||
        maps.abstractAliases.get(abstractId) === targetAbstract ||
        wouldCreateAliasCycle(abstractId, targetAbstract)
      ) {
        continue;
      }
      maps.abstractAliases.set(abstractId, targetAbstract);
      changed = true;
    }

    const nextStyleNumbering = new Map<
      string,
      { numId: string; ilvl: number }
    >();
    // A level's `w:pStyle` makes that paragraph style a list item implicitly.
    for (const [levelKey, level] of maps.abstractLevels) {
      const separator = levelKey.lastIndexOf(":");
      if (separator <= 0) continue;
      const abstractId = levelKey.slice(0, separator);
      const levelText = levelKey.slice(separator + 1);
      const paragraphStyleId = level.paragraphStyleId;
      if (!paragraphStyleId || nextStyleNumbering.has(paragraphStyleId))
        continue;
      const numId = smallestNumId(
        numIdsByAbstract.get(resolveAbstract(abstractId)) ?? [],
      );
      if (!numId) continue;
      const parsedLevel = Number.parseInt(levelText, 10);
      nextStyleNumbering.set(paragraphStyleId, {
        numId,
        ilvl: Number.isFinite(parsedLevel) ? Math.max(0, parsedLevel) : 0,
      });
    }
    // `w:styleLink` says this abstract definition is the numbering style X.
    for (const [abstractId, links] of maps.abstractStyleLinks) {
      if (!links.styleLink || nextStyleNumbering.has(links.styleLink)) continue;
      const numId = smallestNumId(
        numIdsByAbstract.get(resolveAbstract(abstractId)) ?? [],
      );
      if (!numId) continue;
      nextStyleNumbering.set(links.styleLink, { numId, ilvl: 0 });
    }
    // Derived styles inherit an implicitly linked list through `w:basedOn`
    // unless they declare their own `w:numPr` (including `w:numId="0"`).
    for (const styleId of numberStyleIds) {
      if (nextStyleNumbering.has(styleId) || styleReferences.has(styleId)) {
        continue;
      }
      let baseId = basedOnById.get(styleId);
      const seen = new Set<string>([styleId]);
      while (baseId && !seen.has(baseId)) {
        seen.add(baseId);
        if (styleReferences.has(baseId)) break;
        const inherited = nextStyleNumbering.get(baseId);
        if (inherited) {
          nextStyleNumbering.set(styleId, { ...inherited });
          break;
        }
        baseId = basedOnById.get(baseId);
      }
    }

    const sameStyleNumbering =
      nextStyleNumbering.size === maps.styleNumbering.size &&
      Array.from(nextStyleNumbering.entries()).every(
        ([styleId, reference]) =>
          maps.styleNumbering.get(styleId)?.numId === reference.numId &&
          maps.styleNumbering.get(styleId)?.ilvl === reference.ilvl,
      );
    if (!sameStyleNumbering) {
      maps.styleNumbering = nextStyleNumbering;
      changed = true;
    }
    if (!changed) break;
  }

  return maps;
}

function resolveAbstractId(
  numberingMaps: NumberingMaps,
  abstractId: string,
): string {
  return numberingMaps.abstractAliases.get(abstractId) ?? abstractId;
}

function effectiveLevel(
  numberingMaps: NumberingMaps,
  numId: string,
  ilvl: number,
): NumberingLevel {
  const originalAbstractId = numberingMaps.numToAbstractId.get(numId);
  const abstractId = originalAbstractId
    ? resolveAbstractId(numberingMaps, originalAbstractId)
    : undefined;
  const base = abstractId
    ? numberingMaps.abstractLevels.get(`${abstractId}:${ilvl}`)
    : undefined;
  const override = numberingMaps.numOverrideLevels.get(`${numId}:${ilvl}`);
  // A nested w:lvl is a complete replacement for the abstract level. Only a
  // lone w:startOverride inherits the remaining abstract-level properties.
  return override ?? base ?? {};
}

export function parseParagraphNumberingRevision(
  paragraphProperties: XmlElement | null,
): EditorNumberingRevision | undefined {
  if (!paragraphProperties) return undefined;
  const numPr = getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "numPr");
  const change = getFirstChildByTagNameNS(numPr, WORD_NS, "numberingChange");
  const metadata = parseRevisionMetadata(change);
  if (!metadata) return undefined;
  const original = getAttributeValue(change, "original") ?? undefined;
  return {
    ...metadata,
    ...(original !== undefined ? { original } : {}),
  };
}

interface ListResolutionOptions {
  /** Style definitions must not consume a real paragraph's start override. */
  trackInstance?: boolean;
  /** Disable `w:lvl/w:pStyle` lookup when parsing a style definition itself. */
  implicitStyleNumbering?: boolean;
  /** Style id for `w:numPr`-less or level-only style definitions. */
  styleId?: string;
}

function buildListForNumbering(
  numId: string,
  safeLevel: number,
  numberingMaps: NumberingMaps,
  options: ListResolutionOptions,
):
  | { list: EditorParagraphListStyle; indent?: NumberingLevel["indent"] }
  | undefined {
  const originalAbstractId = numberingMaps.numToAbstractId.get(numId);
  const resolvedAbstractId = originalAbstractId
    ? resolveAbstractId(numberingMaps, originalAbstractId)
    : undefined;
  const multiLevelType = resolvedAbstractId
    ? numberingMaps.abstractMultiLevelType.get(resolvedAbstractId)
    : undefined;
  const metadataAbstractId = resolvedAbstractId ?? originalAbstractId;
  const nsid = metadataAbstractId
    ? numberingMaps.abstractNsid.get(metadataAbstractId)
    : undefined;
  const tmpl = metadataAbstractId
    ? numberingMaps.abstractTmpl.get(metadataAbstractId)
    : undefined;
  const restartAfterBreak = Boolean(
    (originalAbstractId &&
      numberingMaps.restartAfterBreak.has(originalAbstractId)) ||
    (resolvedAbstractId &&
      numberingMaps.restartAfterBreak.has(resolvedAbstractId)),
  );
  // `singleLevel` definitions have one effective level; a stray deeper ilvl
  // still renders with level 0 instead of an empty definition.
  if (multiLevelType === "singleLevel") safeLevel = 0;
  const effective = effectiveLevel(numberingMaps, numId, safeLevel);
  const levelFormats: ListFormat[] = [];
  for (let index = 0; index <= safeLevel; index += 1) {
    levelFormats[index] =
      effectiveLevel(numberingMaps, numId, index).format ?? "decimal";
  }

  const instanceKey = `${numId}:${safeLevel}`;
  const isFirstInInstance = !numberingMaps.seenInstances.has(instanceKey);
  // Style definitions are not paragraphs: resolving their numPr must not
  // consume the instance's start override before the first real paragraph.
  if (options.trackInstance !== false) {
    numberingMaps.seenInstances.add(instanceKey);
  }
  const abstractLevelStarts: number[] = [];
  const levelRestartStarts: number[] = [];
  const levelStartOverrides: Array<number | undefined> = [];
  const levelRestartAfter: Array<number | undefined> = [];
  for (let index = 0; index <= 8; index += 1) {
    const baseLevel = resolvedAbstractId
      ? numberingMaps.abstractLevels.get(`${resolvedAbstractId}:${index}`)
      : undefined;
    const overrideLevel = numberingMaps.numOverrideLevels.get(
      `${numId}:${index}`,
    );
    const startOverride = numberingMaps.numStartOverrides.get(
      `${numId}:${index}`,
    );
    const overrideOwnStart = overrideLevel?.hasExplicitStart
      ? overrideLevel.startAt
      : undefined;
    const effectiveStartOverride =
      startOverride !== undefined
        ? (overrideOwnStart ?? startOverride)
        : undefined;
    abstractLevelStarts[index] = baseLevel?.startAt ?? 1;
    levelRestartStarts[index] =
      effectiveStartOverride ??
      (overrideLevel ? (overrideOwnStart ?? 1) : (baseLevel?.startAt ?? 1));
    levelStartOverrides[index] = effectiveStartOverride;
    levelRestartAfter[index] = (overrideLevel ?? baseLevel)?.restartAfterLevel;
  }
  const effectiveStartOverride = levelStartOverrides[safeLevel];
  const startAt = isFirstInInstance
    ? (effectiveStartOverride ?? abstractLevelStarts[safeLevel])
    : undefined;

  const abstractPictureId = resolvedAbstractId
    ? numberingMaps.abstractLevels.get(`${resolvedAbstractId}:${safeLevel}`)
        ?.levelPictureId
    : undefined;
  const pictureId = effective.levelPictureId ?? abstractPictureId;
  // An unresolved picture bullet falls back to the text level definition;
  // its XML stays preserved in the source package. No glyph is invented.
  const pictureBullet = pictureId
    ? numberingMaps.pictureBullets.get(pictureId)
    : undefined;
  const list: EditorParagraphListStyle = {
    kind: pictureBullet ? "bullet" : (effective.kind ?? "ordered"),
    level: safeLevel,
    instanceId: numId,
    suffix: effective.suffix ?? "tab",
    ...(effective.format ? { format: effective.format } : {}),
    ...(levelFormats.length ? { levelFormats } : {}),
    ...(effective.levelText ? { levelText: effective.levelText } : {}),
    ...(effective.nullText ? { nullText: true } : {}),
    ...(effective.alignment ? { alignment: effective.alignment } : {}),
    ...(effective.legal !== undefined ? { legal: effective.legal } : {}),
    ...(startAt !== undefined && startAt !== 1 ? { startAt } : {}),
    ...(effective.bulletGlyph ? { bulletGlyph: effective.bulletGlyph } : {}),
    ...(effective.bulletFont ? { bulletFont: effective.bulletFont } : {}),
    ...(effective.labelStyle
      ? { labelStyle: { ...effective.labelStyle } }
      : {}),
    ...(pictureBullet ? { bulletPicture: pictureBullet } : {}),
  };

  const sourceNumId = parseSourceNumberingId(numId, 1);
  const sourceAbstractNumId = parseSourceNumberingId(
    numberingMaps.numToAbstractId.get(numId),
    0,
  );
  const styleLinks = originalAbstractId
    ? numberingMaps.abstractStyleLinks.get(originalAbstractId)
    : undefined;
  const counterKey = `abstract:${
    resolvedAbstractId ?? originalAbstractId ?? numId
  }`;
  setEditorListOoxmlNumberingMetadata(list, {
    ...(restartAfterBreak ? { restartAfterBreak } : {}),
    ...(sourceNumId !== undefined ? { sourceNumId } : {}),
    ...(sourceAbstractNumId !== undefined ? { sourceAbstractNumId } : {}),
    ...(effective.rawFormat ? { format: effective.rawFormat } : {}),
    ...(effective.restartAfterLevel !== undefined
      ? { restartAfterLevel: effective.restartAfterLevel }
      : {}),
    ...(effective.paragraphStyleId
      ? { paragraphStyleId: effective.paragraphStyleId }
      : {}),
    ...(styleLinks?.numStyleLink
      ? { numStyleLink: styleLinks.numStyleLink }
      : {}),
    ...(styleLinks?.styleLink ? { styleLink: styleLinks.styleLink } : {}),
    ...(multiLevelType ? { multiLevelType } : {}),
    ...(nsid ? { nsid } : {}),
    ...(tmpl ? { tmpl } : {}),
    abstractLevelStarts,
    levelRestartStarts,
    levelStartOverrides,
    levelRestartAfter,
    counterKey,
  });

  return {
    list,
    indent: effective.indent,
  };
}

/** Builds the list a paragraph style receives through `w:pStyle`/`w:styleLink`. */
export function listForStyleNumbering(
  styleId: string,
  numberingMaps: NumberingMaps,
):
  | { list: EditorParagraphListStyle; indent?: NumberingLevel["indent"] }
  | undefined {
  const reference = numberingMaps.styleNumbering.get(styleId);
  if (!reference || reference.numId === "0") return undefined;
  return buildListForNumbering(reference.numId, reference.ilvl, numberingMaps, {
    trackInstance: false,
  });
}

export function parseParagraphList(
  paragraphProperties: XmlElement | null,
  numberingMaps: NumberingMaps,
  options: ListResolutionOptions = {},
):
  | { list: EditorParagraphListStyle; indent?: NumberingLevel["indent"] }
  | undefined {
  if (!paragraphProperties) return undefined;
  const numPr = getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "numPr");
  const styleId =
    getAttributeValue(
      getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "pStyle"),
      "val",
    ) ?? options.styleId;
  let numId: string | undefined;
  let ilvlRaw = "0";
  if (numPr) {
    const explicitNumId = getAttributeValue(
      getFirstChildByTagNameNS(numPr, WORD_NS, "numId"),
      "val",
    );
    const explicitIlvl = getAttributeValue(
      getFirstChildByTagNameNS(numPr, WORD_NS, "ilvl"),
      "val",
    );
    if (explicitNumId === "0") return undefined;
    if (explicitNumId) {
      numId = explicitNumId;
      ilvlRaw = explicitIlvl ?? "0";
    } else {
      // A level-only `w:numPr` (`w:ilvl` without `w:numId`) overrides the
      // level of the list instance inherited from the paragraph style.
      const reference = styleId
        ? (numberingMaps.styleNumbering.get(styleId) ??
          numberingMaps.styleNumPrReferences.get(styleId))
        : undefined;
      if (!reference || reference.numId === "0") return undefined;
      numId = reference.numId;
      ilvlRaw = explicitIlvl ?? String(reference.ilvl);
    }
  } else {
    if (options.implicitStyleNumbering === false) return undefined;
    const reference = styleId
      ? numberingMaps.styleNumbering.get(styleId)
      : undefined;
    if (!reference) return undefined;
    numId = reference.numId;
    ilvlRaw = String(reference.ilvl);
  }
  if (!numId || numId === "0") return undefined;
  const level = Number.parseInt(ilvlRaw, 10);
  const safeLevel = Number.isFinite(level) ? Math.max(0, level) : 0;
  return buildListForNumbering(numId, safeLevel, numberingMaps, options);
}
