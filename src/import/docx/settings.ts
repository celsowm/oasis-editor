import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import {
  OFFICE_REL_NS,
  WORD_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getFirstW14Child,
  getAttributeValue,
  parseOnOffProperty,
} from "./xmlHelpers.js";
import { twipsToPoints } from "./units.js";
import {
  parseZoomFitMode,
  parseZoomPercent,
  type EditorZoomFitMode,
} from "@/core/zoom.js";
import type {
  EditorFootnoteNumberFormat,
  EditorFootnoteRestart,
  EditorFootnoteSettings,
  EditorEndnoteSettings,
  EditorMathSettings,
  EditorNotePosition,
} from "@/core/model.js";

export interface DocxSettings {
  hideSpellingErrors?: boolean;
  hideGrammaticalErrors?: boolean;
  trackRevisions?: boolean;
  doNotTrackMoves?: boolean;
  removePersonalInformation?: boolean;
  removeDateAndTime?: boolean;
  displayBackgroundShape?: boolean;
  documentProtection?: {
    edit?: string;
    enforcement: boolean;
    formatting?: boolean;
    sourceXml: string;
  };
  adjustLineHeightInTable: boolean;
  allowSpaceOfSameStyleInTable?: boolean;
  doNotUseHTMLParagraphAutoSpacing?: boolean;
  doNotExpandShiftReturn?: boolean;
  decimalSymbol?: string;
  listSeparator?: string;
  defaultTabStop?: number;
  zoomPercent?: number;
  zoomFitMode?: EditorZoomFitMode;
  autoHyphenation?: boolean;
  consecutiveHyphenLimit?: number;
  hyphenationZone?: number;
  doNotHyphenateCaps?: boolean;
  mirrorMargins?: boolean;
  gutterAtTop?: boolean;
  attachedTemplate?: string;
  linkStyles?: boolean;
  /** Raw `w:clrSchemeMapping` overrides (attribute local name → scheme token). */
  clrSchemeMapping?: Record<string, string>;
  /** `w:themeFontLang` language attributes. */
  themeFontLang?: { val?: string; eastAsia?: string; bidi?: string };
  compatibilityMode?: number;
  footnoteSettings?: EditorFootnoteSettings;
  endnoteSettings?: EditorEndnoteSettings;
  math?: EditorMathSettings;
  characterSpacingControl?: string;
  drawingGridHorizontalSpacing?: number;
  drawingGridVerticalSpacing?: number;
  proofState?: {
    spelling?: "clean" | "dirty";
    grammar?: "clean" | "dirty";
  };
  rsidRoot?: string;
  rsids?: string[];
  docId?: string;
  mailMerge?: {
    viewMergedData?: boolean;
    mainDocumentType?: string;
    dataType?: string;
    checkErrors?: string;
    destination?: string;
    sendMailMessage?: boolean;
    mailSubject?: string;
    mailAsAttachment?: boolean;
    doNotSuppressBlankLines?: boolean;
    updateFields?: boolean;
    headerSource?: string;
    dataSource?: string;
  };
}

const NOTE_NUMBER_FORMATS: Record<string, EditorFootnoteNumberFormat> = {
  decimal: "decimal",
  lowerRoman: "lowerRoman",
  upperRoman: "upperRoman",
  lowerLetter: "lowerLetter",
  upperLetter: "upperLetter",
  symbol: "symbol",
};

const NOTE_RESTARTS: Record<string, EditorFootnoteRestart> = {
  continuous: "continuous",
  eachSect: "eachSection",
  eachPage: "eachPage",
};

const NOTE_POSITIONS: Record<string, EditorNotePosition> = {
  pageBottom: "pageBottom",
  beneathText: "beneathText",
  sectEnd: "sectEnd",
  docEnd: "docEnd",
};

function parseProofingState(
  value: string | null,
): "clean" | "dirty" | undefined {
  return value === "clean" || value === "dirty" ? value : undefined;
}

function normalizeHexIdentifier(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && /^[0-9A-Fa-f]{1,32}$/.test(trimmed) ? trimmed : undefined;
}

export function parseNoteSettings(
  element: XmlElement | null,
): EditorFootnoteSettings | undefined {
  if (!element) return undefined;

  const settings: EditorFootnoteSettings = {};
  const position = getAttributeValue(
    getFirstChildByTagNameNS(element, WORD_NS, "pos"),
    "val",
  );
  if (position && NOTE_POSITIONS[position]) {
    settings.position = NOTE_POSITIONS[position];
  }
  const numFmt = getAttributeValue(
    getFirstChildByTagNameNS(element, WORD_NS, "numFmt"),
    "val",
  );
  if (numFmt && NOTE_NUMBER_FORMATS[numFmt]) {
    settings.numberFormat = NOTE_NUMBER_FORMATS[numFmt];
  }

  const numStart = Number.parseInt(
    getAttributeValue(
      getFirstChildByTagNameNS(element, WORD_NS, "numStart"),
      "val",
    ) ?? "",
    10,
  );
  if (Number.isFinite(numStart) && numStart > 0) {
    settings.startAt = numStart;
  }

  const numRestart = getAttributeValue(
    getFirstChildByTagNameNS(element, WORD_NS, "numRestart"),
    "val",
  );
  if (numRestart && NOTE_RESTARTS[numRestart]) {
    settings.restart = NOTE_RESTARTS[numRestart];
  }

  return Object.keys(settings).length > 0 ? settings : undefined;
}

function getRelationshipIdAttribute(element: XmlElement): string | undefined {
  const relationalId = element.getAttributeNS(OFFICE_REL_NS, "id");
  if (relationalId) return relationalId;
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attribute = element.attributes.item(index);
    if (
      attribute?.localName === "id" &&
      attribute.namespaceURI &&
      (attribute.namespaceURI === OFFICE_REL_NS ||
        attribute.namespaceURI.endsWith("/relationships"))
    ) {
      return attribute.value || undefined;
    }
  }
  return element.getAttribute("r:id") || undefined;
}

const MATH_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math";

function mathValue(
  element: XmlElement | null,
  localName: string,
): string | null {
  const child = getFirstChildByTagNameNS(element, MATH_NS, localName);
  if (!child) return null;
  return (
    child.getAttributeNS(MATH_NS, "val") ??
    child.getAttribute("m:val") ??
    child.getAttribute("val")
  );
}

function mathOnOff(
  element: XmlElement | null,
  localName: string,
): boolean | undefined {
  const child = getFirstChildByTagNameNS(element, MATH_NS, localName);
  if (!child) return undefined;
  const raw = (
    child.getAttributeNS(MATH_NS, "val") ??
    child.getAttribute("m:val") ??
    child.getAttribute("val") ??
    ""
  )
    .trim()
    .toLowerCase();
  return !(raw === "0" || raw === "false" || raw === "off");
}

function mathMeasurePoints(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const trimmed = value.trim();
  const percent = trimmed.endsWith("%");
  const amount = Number.parseFloat(percent ? trimmed.slice(0, -1) : trimmed);
  if (!Number.isFinite(amount)) return undefined;
  if (percent) return (amount / 100) * 72;
  return amount / 20;
}

function parseMathSettings(
  settings: XmlElement,
): EditorMathSettings | undefined {
  const mathPr = getFirstChildByTagNameNS(settings, MATH_NS, "mathPr");
  if (!mathPr) return undefined;
  const result: EditorMathSettings = {};
  const mathFont = mathValue(mathPr, "mathFont");
  if (mathFont?.trim()) result.mathFont = mathFont.trim();
  const brkBin = mathValue(mathPr, "brkBin")?.trim();
  if (brkBin === "before" || brkBin === "after" || brkBin === "repeat") {
    result.brkBin = brkBin;
  }
  const brkBinSub = mathValue(mathPr, "brkBinSub")?.trim();
  if (brkBinSub === "--" || brkBinSub === "-+" || brkBinSub === "+-") {
    result.brkBinSub = brkBinSub;
  }
  const smallFrac = mathOnOff(mathPr, "smallFrac");
  if (smallFrac !== undefined) result.smallFrac = smallFrac;
  const dispDef = mathOnOff(mathPr, "dispDef");
  if (dispDef !== undefined) result.dispDef = dispDef;
  const defJc = mathValue(mathPr, "defJc")?.trim();
  if (
    defJc === "centerGroup" ||
    defJc === "center" ||
    defJc === "left" ||
    defJc === "right"
  ) {
    result.defJc = defJc;
  }
  for (const key of [
    "lMargin",
    "rMargin",
    "preSp",
    "postSp",
    "interSp",
    "intraSp",
    "wrapIndent",
  ] as const) {
    const value = mathMeasurePoints(mathValue(mathPr, key));
    if (value === undefined) continue;
    if (key === "wrapIndent")
      result.wrapIndent = Math.min(1584, Math.max(0, value));
    else result[key] = value;
  }
  const wrapRight = mathOnOff(mathPr, "wrapRight");
  if (wrapRight !== undefined) {
    result.wrapRight = wrapRight;
    if (wrapRight) result.wrapIndent = undefined;
  }
  const intLim = mathValue(mathPr, "intLim")?.trim();
  if (intLim === "subSup" || intLim === "undOvr") result.intLim = intLim;
  const naryLim = mathValue(mathPr, "naryLim")?.trim();
  if (naryLim === "subSup" || naryLim === "undOvr") result.naryLim = naryLim;
  return Object.keys(result).length > 0 ? result : undefined;
}

export function parseSettings(
  xml: string | null,
  relationships?: ReadonlyMap<string, string>,
): DocxSettings {
  const settings: DocxSettings = {
    adjustLineHeightInTable: true, // Default to true for parity
  };
  if (!xml) {
    return settings;
  }

  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.documentElement) {
    settings.hideSpellingErrors = parseOnOffProperty(
      doc.documentElement,
      "hideSpellingErrors",
    );
    settings.hideGrammaticalErrors = parseOnOffProperty(
      doc.documentElement,
      "hideGrammaticalErrors",
    );
    settings.trackRevisions = parseOnOffProperty(
      doc.documentElement,
      "trackRevisions",
    );
    settings.doNotTrackMoves = parseOnOffProperty(
      doc.documentElement,
      "doNotTrackMoves",
    );
    const removePersonalInformation = parseOnOffProperty(
      doc.documentElement,
      "removePersonalInformation",
    );
    if (removePersonalInformation !== undefined) {
      settings.removePersonalInformation = removePersonalInformation;
    }
    const removeDateAndTime = parseOnOffProperty(
      doc.documentElement,
      "removeDateAndTime",
    );
    if (removeDateAndTime !== undefined) {
      settings.removeDateAndTime = removeDateAndTime;
    }
    const displayBackgroundShape = parseOnOffProperty(
      doc.documentElement,
      "displayBackgroundShape",
    );
    if (displayBackgroundShape !== undefined) {
      settings.displayBackgroundShape = displayBackgroundShape;
    }
  }
  const protection = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "documentProtection",
  );
  if (protection) {
    const enforcement = getAttributeValue(protection, "enforcement");
    const formatting = getAttributeValue(protection, "formatting");
    const hash = getAttributeValue(protection, "hash");
    const salt = getAttributeValue(protection, "salt");
    const spinCount = getAttributeValue(protection, "spinCount");
    const algorithm = getAttributeValue(protection, "cryptAlgorithmSid");
    const cryptProviderType = getAttributeValue(
      protection,
      "cryptProviderType",
    );
    settings.documentProtection = {
      edit: getAttributeValue(protection, "edit") ?? undefined,
      enforcement:
        enforcement === "1" || enforcement === "true" || enforcement === "on",
      ...(formatting !== null
        ? {
            formatting:
              formatting === "1" ||
              formatting === "true" ||
              formatting === "on",
          }
        : {}),
      ...(cryptProviderType !== null ? { cryptProviderType } : {}),
      ...(hash !== null ? { hash } : {}),
      ...(salt !== null ? { salt } : {}),
      ...(spinCount !== null ? { spinCount: Number(spinCount) } : {}),
      ...(algorithm !== null ? { algorithm } : {}),
      sourceXml: new XMLSerializer().serializeToString(protection),
    };
  }
  const mailMerge = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "mailMerge",
  );
  if (mailMerge) {
    const headerSource = getFirstChildByTagNameNS(
      mailMerge,
      WORD_NS,
      "headerSource",
    );
    const dataSource = getFirstChildByTagNameNS(
      mailMerge,
      WORD_NS,
      "dataSource",
    );
    const viewMergedData = getAttributeValue(mailMerge, "viewMergedData");
    const mainDocumentType = getAttributeValue(mailMerge, "mainDocumentType");
    const dataType = getAttributeValue(mailMerge, "dataType");
    const checkErrors = getAttributeValue(mailMerge, "checkErrors");
    const destination = getAttributeValue(mailMerge, "destination");
    const sendMailMessage = getAttributeValue(mailMerge, "sendMailMessage");
    const mailSubject = getAttributeValue(mailMerge, "mailSubject");
    const mailAsAttachment = getAttributeValue(mailMerge, "mailAsAttachment");
    const doNotSuppressBlankLines = getAttributeValue(
      mailMerge,
      "doNotSuppressBlankLines",
    );
    const updateFields = getAttributeValue(mailMerge, "updateFields");
    const headerSourceVal = headerSource
      ? getAttributeValue(headerSource, "val")
      : null;
    const dataSourceVal = dataSource
      ? getAttributeValue(dataSource, "val")
      : null;
    settings.mailMerge = {
      ...(viewMergedData !== null
        ? {
            viewMergedData:
              viewMergedData === "1" ||
              viewMergedData === "true" ||
              viewMergedData === "on",
          }
        : {}),
      ...(mainDocumentType !== null ? { mainDocumentType } : {}),
      ...(dataType !== null ? { dataType } : {}),
      ...(checkErrors !== null ? { checkErrors } : {}),
      ...(destination !== null ? { destination } : {}),
      ...(sendMailMessage !== null
        ? {
            sendMailMessage:
              sendMailMessage === "1" ||
              sendMailMessage === "true" ||
              sendMailMessage === "on",
          }
        : {}),
      ...(mailSubject !== null ? { mailSubject } : {}),
      ...(mailAsAttachment !== null
        ? {
            mailAsAttachment:
              mailAsAttachment === "1" ||
              mailAsAttachment === "true" ||
              mailAsAttachment === "on",
          }
        : {}),
      ...(doNotSuppressBlankLines !== null
        ? {
            doNotSuppressBlankLines:
              doNotSuppressBlankLines === "1" ||
              doNotSuppressBlankLines === "true" ||
              doNotSuppressBlankLines === "on",
          }
        : {}),
      ...(updateFields !== null
        ? {
            updateFields:
              updateFields === "1" ||
              updateFields === "true" ||
              updateFields === "on",
          }
        : {}),
      ...(headerSourceVal !== null ? { headerSource: headerSourceVal } : {}),
      ...(dataSourceVal !== null ? { dataSource: dataSourceVal } : {}),
    };
  }
  const defaultTabStop = twipsToPoints(
    getAttributeValue(
      getFirstChildByTagNameNS(doc.documentElement, WORD_NS, "defaultTabStop"),
      "val",
    ),
  );
  if (
    defaultTabStop !== undefined &&
    Number.isFinite(defaultTabStop) &&
    defaultTabStop > 0
  ) {
    settings.defaultTabStop = defaultTabStop;
  }
  const zoomElement = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "zoom",
  );
  const zoomPercent = parseZoomPercent(
    getAttributeValue(zoomElement, "percent"),
  );
  if (zoomPercent !== undefined) {
    settings.zoomPercent = zoomPercent;
  }
  const zoomFitMode = parseZoomFitMode(getAttributeValue(zoomElement, "val"));
  if (zoomFitMode !== undefined) {
    settings.zoomFitMode = zoomFitMode;
  }
  // Hyphenation settings are direct children of `w:settings` (not `w:compat`).
  const autoHyphenation = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "autoHyphenation",
  );
  if (autoHyphenation) {
    const val = getAttributeValue(autoHyphenation, "val");
    settings.autoHyphenation = val !== "0" && val !== "false";
  }
  if (doc.documentElement)
    settings.gutterAtTop = parseOnOffProperty(
      doc.documentElement,
      "gutterAtTop",
    );
  const mirrorMargins = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "mirrorMargins",
  );
  if (mirrorMargins) {
    const val = getAttributeValue(mirrorMargins, "val");
    settings.mirrorMargins = val !== "0" && val !== "false";
  }
  const attachedTemplate = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "attachedTemplate",
  );
  if (attachedTemplate) {
    const relationshipId = getRelationshipIdAttribute(attachedTemplate);
    const target = relationshipId
      ? relationships?.get(relationshipId)
      : undefined;
    if (target) settings.attachedTemplate = target;
  }
  const linkStyles = doc.documentElement
    ? parseOnOffProperty(doc.documentElement, "linkStyles")
    : undefined;
  if (linkStyles !== undefined) {
    settings.linkStyles = linkStyles;
  }
  const clrSchemeMapping = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "clrSchemeMapping",
  );
  if (clrSchemeMapping) {
    const mapping: Record<string, string> = {};
    for (
      let index = 0;
      index < clrSchemeMapping.attributes.length;
      index += 1
    ) {
      const attribute = clrSchemeMapping.attributes.item(index);
      if (!attribute) continue;
      const name = attribute.localName ?? attribute.name.replace(/^w:/, "");
      const value = attribute.value?.trim();
      if (value && name !== "xmlns") mapping[name] = value;
    }
    if (Object.keys(mapping).length > 0) settings.clrSchemeMapping = mapping;
  }
  const themeFontLang = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "themeFontLang",
  );
  if (themeFontLang) {
    const val = getAttributeValue(themeFontLang, "val") ?? undefined;
    const eastAsia = getAttributeValue(themeFontLang, "eastAsia") ?? undefined;
    const bidi = getAttributeValue(themeFontLang, "bidi") ?? undefined;
    if (val || eastAsia || bidi) {
      settings.themeFontLang = {
        ...(val ? { val } : {}),
        ...(eastAsia ? { eastAsia } : {}),
        ...(bidi ? { bidi } : {}),
      };
    }
  }
  const doNotHyphenateCaps = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "doNotHyphenateCaps",
  );
  if (doNotHyphenateCaps) {
    const val = getAttributeValue(doNotHyphenateCaps, "val");
    settings.doNotHyphenateCaps = val !== "0" && val !== "false";
  }
  const consecutiveHyphenLimit = Number.parseInt(
    getAttributeValue(
      getFirstChildByTagNameNS(
        doc.documentElement,
        WORD_NS,
        "consecutiveHyphenLimit",
      ),
      "val",
    ) ?? "",
    10,
  );
  if (Number.isFinite(consecutiveHyphenLimit) && consecutiveHyphenLimit >= 0) {
    settings.consecutiveHyphenLimit = consecutiveHyphenLimit;
  }
  const hyphenationZone = twipsToPoints(
    getAttributeValue(
      getFirstChildByTagNameNS(doc.documentElement, WORD_NS, "hyphenationZone"),
      "val",
    ),
  );
  if (hyphenationZone !== undefined) {
    settings.hyphenationZone = hyphenationZone;
  }
  const parseNonNegativeTwips = (localName: string): number | undefined => {
    const value = twipsToPoints(
      getAttributeValue(
        getFirstChildByTagNameNS(doc.documentElement, WORD_NS, localName),
        "val",
      ),
    );
    return value !== undefined && Number.isFinite(value) && value >= 0
      ? value
      : undefined;
  };
  const drawingGridHorizontalSpacing = parseNonNegativeTwips(
    "drawingGridHorizontalSpacing",
  );
  if (drawingGridHorizontalSpacing !== undefined) {
    settings.drawingGridHorizontalSpacing = drawingGridHorizontalSpacing;
  }
  const drawingGridVerticalSpacing = parseNonNegativeTwips(
    "drawingGridVerticalSpacing",
  );
  if (drawingGridVerticalSpacing !== undefined) {
    settings.drawingGridVerticalSpacing = drawingGridVerticalSpacing;
  }
  const proofStateElement = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "proofState",
  );
  if (proofStateElement) {
    const spelling = parseProofingState(
      getAttributeValue(proofStateElement, "spelling"),
    );
    const grammar = parseProofingState(
      getAttributeValue(proofStateElement, "grammar"),
    );
    if (spelling || grammar) {
      settings.proofState = {
        ...(spelling ? { spelling } : {}),
        ...(grammar ? { grammar } : {}),
      };
    }
  }
  const rsidsElement = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "rsids",
  );
  if (rsidsElement) {
    const rsidRoot = normalizeHexIdentifier(
      getAttributeValue(
        getFirstChildByTagNameNS(rsidsElement, WORD_NS, "rsidRoot"),
        "val",
      ),
    );
    if (rsidRoot) settings.rsidRoot = rsidRoot;
    const rsids = getChildrenByTagNameNS(rsidsElement, WORD_NS, "rsid")
      .map((element) =>
        normalizeHexIdentifier(getAttributeValue(element, "val")),
      )
      .filter((value): value is string => value !== undefined);
    if (rsids.length > 0) settings.rsids = rsids;
  }
  const docIdElement = getFirstW14Child(doc.documentElement, "docId");
  const docId = normalizeHexIdentifier(getAttributeValue(docIdElement, "val"));
  if (docId) settings.docId = docId;
  const parseRegionalSymbol = (localName: string): string | undefined => {
    const value = getAttributeValue(
      getFirstChildByTagNameNS(doc.documentElement, WORD_NS, localName),
      "val",
    );
    return typeof value === "string" && value.length > 0 && value.length <= 64
      ? value
      : undefined;
  };
  const decimalSymbol = parseRegionalSymbol("decimalSymbol");
  if (decimalSymbol !== undefined) {
    settings.decimalSymbol = decimalSymbol;
  }
  const listSeparator = parseRegionalSymbol("listSeparator");
  if (listSeparator !== undefined) {
    settings.listSeparator = listSeparator;
  }
  settings.footnoteSettings = parseNoteSettings(
    getFirstChildByTagNameNS(doc.documentElement, WORD_NS, "footnotePr"),
  );
  settings.endnoteSettings = parseNoteSettings(
    getFirstChildByTagNameNS(doc.documentElement, WORD_NS, "endnotePr"),
  );
  const compat = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "compat",
  );
  if (compat) {
    settings.doNotExpandShiftReturn =
      parseOnOffProperty(compat, "doNotExpandShiftReturn") ?? false;
    const doNotUseHTMLParagraphAutoSpacing = parseOnOffProperty(
      compat,
      "doNotUseHTMLParagraphAutoSpacing",
    );
    if (doNotUseHTMLParagraphAutoSpacing !== undefined) {
      settings.doNotUseHTMLParagraphAutoSpacing =
        doNotUseHTMLParagraphAutoSpacing;
    }
    const adjustLineHeightInTable = getFirstChildByTagNameNS(
      compat,
      WORD_NS,
      "adjustLineHeightInTable",
    );
    if (adjustLineHeightInTable) {
      const val = getAttributeValue(adjustLineHeightInTable, "val");
      settings.adjustLineHeightInTable = val !== "0" && val !== "false";
    }
    const allowSpace = getFirstChildByTagNameNS(
      compat,
      WORD_NS,
      "allowSpaceOfSameStyleInTable",
    );
    if (allowSpace) {
      const val = getAttributeValue(allowSpace, "val");
      settings.allowSpaceOfSameStyleInTable = val !== "0" && val !== "false";
    }
    const compatSettings = compat.getElementsByTagNameNS(
      WORD_NS,
      "compatSetting",
    );
    for (let index = 0; index < compatSettings.length; index += 1) {
      const setting = compatSettings.item(index);
      if (getAttributeValue(setting, "name") !== "compatibilityMode") continue;
      const mode = Number.parseInt(getAttributeValue(setting, "val") ?? "", 10);
      if (Number.isFinite(mode) && mode > 0) settings.compatibilityMode = mode;
    }
  }
  const characterSpacingControl = getFirstChildByTagNameNS(
    doc.documentElement,
    WORD_NS,
    "characterSpacingControl",
  );
  if (characterSpacingControl) {
    const val = getAttributeValue(characterSpacingControl, "val");
    if (typeof val === "string" && val.length > 0) {
      settings.characterSpacingControl = val;
    }
  }
  if (doc.documentElement) {
    const math = parseMathSettings(doc.documentElement);
    if (math) settings.math = math;
  }
  return settings;
}
