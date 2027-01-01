import { embeddedFontTags } from "@/ooxml/word/embeddedFonts.js";
import type JSZip from "jszip";
import { serializeDocumentVariables } from "@/ooxml/word/documentVariables.js";
import {
  COMMENT_METADATA_PARTS,
  type CommentMetadataKind,
  type CommentMetadataParts,
} from "@/ooxml/word/commentMetadataParts.js";
import type {
  EditorFontInfo,
  EditorFootnoteSettings,
  EditorMathSettings,
} from "@/core/model.js";
import {
  isExportableZoomPercent,
  type EditorZoomFitMode,
} from "@/core/zoom.js";
import { imageContentTypeDefaults } from "@/utils/imageFormats.js";
import type {
  DocContext,
  DocSmartArtPart,
  PartDefinition,
} from "./docxTypes.js";
import {
  escapeXml,
  OFFICE_REL_NS,
  PACKAGE_REL_NS,
  pointsToTwips,
  WORD_NS,
} from "./xmlUtils.js";

// Builders for the OPC package scaffolding XML parts: `[Content_Types].xml`,
// the root and document relationship parts, `settings.xml` and per-part
// relationships. Extracted from exportEditorDocumentToDocx so the orchestrator
// only assembles parts, not their markup (S2).

export function buildContentTypesXml(
  hasNumbering: boolean,
  imageExtensions: Iterable<string>,
  hasSettings: boolean,
  parts: PartDefinition[],
  hasFootnotes: boolean,
  hasEndnotes: boolean,
  hasStyles: boolean,
  hasComments: boolean,
  hasFontTable: boolean,
  hasTheme = false,
  commentMetadataParts?: CommentMetadataParts,
  chartPaths: Iterable<string> = [],
  diagramParts: DocSmartArtPart[] = [],
  hasEmbeddedFonts = false,
  mainDocumentContentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
  hasGlossary = false,
  hasBibliographySources = false,
): string {
  const commentMetadataOverrides = commentMetadataParts
    ? (Object.keys(COMMENT_METADATA_PARTS) as CommentMetadataKind[])
        .filter((kind) => Boolean(commentMetadataParts[kind]))
        .map(
          (kind): string =>
            `<Override PartName="/${COMMENT_METADATA_PARTS[kind].path}" ContentType="${COMMENT_METADATA_PARTS[kind].contentType}"/>`,
        )
        .join("")
    : "";
  const chartOverrides = Array.from(new Set(chartPaths))
    .map(
      (path): string =>
        `<Override PartName="/${escapeXml(path)}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    )
    .join("");
  const diagramOverrides = diagramParts
    .map(
      (part) =>
        `<Override PartName="/${escapeXml(part.path)}" ContentType="${part.contentType}"/>`,
    )
    .join("");
  const overrides = parts
    .map((part): string => {
      const contentType =
        part.kind === "header"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";
      return `<Override PartName="/word/${part.path}" ContentType="${contentType}"/>`;
    })
    .join("");
  const fontTypes = hasEmbeddedFonts
    ? '<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/><Default Extension="ttf" ContentType="application/x-font-ttf"/><Default Extension="otf" ContentType="font/otf"/><Default Extension="woff" ContentType="font/woff"/><Default Extension="woff2" ContentType="font/woff2"/>'
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageContentTypeDefaults(
    imageExtensions,
  )}${fontTypes}<Override PartName="/word/document.xml" ContentType="${escapeXml(mainDocumentContentType)}"/>${
    hasStyles
      ? '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      : ""
  }${
    hasNumbering
      ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
      : ""
  }${
    hasSettings
      ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
      : ""
  }${
    hasFootnotes
      ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>'
      : ""
  }${
    hasEndnotes
      ? '<Override PartName="/word/endnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml"/>'
      : ""
  }${
    hasComments
      ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' +
        '<Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/>'
      : ""
  }${
    hasFontTable
      ? '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>'
      : ""
  }${hasTheme ? '<Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : ""}${
    hasGlossary
      ? '<Override PartName="/word/glossary/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.glossary+xml"/>'
      : ""
  }${
    hasBibliographySources
      ? '<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>'
      : ""
  }${commentMetadataOverrides}${chartOverrides}${diagramOverrides}${overrides}</Types>`;
}

export function buildRootRelationshipsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_REL_NS}"><Relationship Id="rId1" Type="${OFFICE_REL_NS}/officeDocument" Target="word/document.xml"/></Relationships>`;
}

export function buildDocumentRelationshipsXml(
  hasNumbering: boolean,
  hasSettings: boolean,
  images: DocContext["images"],
  hyperlinks: DocContext["hyperlinks"],
  parts: PartDefinition[],
  hasFootnotes: boolean,
  hasEndnotes: boolean,
  hasStyles: boolean,
  hasComments: boolean,
  hasFontTable: boolean,
  hasTheme = false,
  commentMetadataParts?: CommentMetadataParts,
  charts: DocContext["charts"] = [],
  smartArts: DocContext["smartArts"] = [],
  hasGlossary = false,
  hasBibliographySources = false,
): string {
  let rels = "";
  if (hasStyles)
    rels += `<Relationship Id="rIdStyles" Type="${OFFICE_REL_NS}/styles" Target="styles.xml"/>`;
  if (hasNumbering)
    rels += `<Relationship Id="rIdNum" Type="${OFFICE_REL_NS}/numbering" Target="numbering.xml"/>`;
  if (hasSettings)
    rels += `<Relationship Id="rIdSettings" Type="${OFFICE_REL_NS}/settings" Target="settings.xml"/>`;
  for (const hyperlink of hyperlinks) {
    rels += `<Relationship Id="${hyperlink.rId}" Type="${OFFICE_REL_NS}/hyperlink" Target="${escapeXml(hyperlink.href)}" TargetMode="External"/>`;
  }
  for (const img of images) {
    const targetMode = img.kind === "linked" ? ' TargetMode="External"' : "";
    rels += `<Relationship Id="${img.rId}" Type="${OFFICE_REL_NS}/image" Target="${escapeXml(img.target)}"${targetMode}/>`;
  }
  for (const diagram of smartArts) {
    for (const part of diagram.parts) {
      rels += `<Relationship Id="${part.rId}" Type="${part.attribute === "drawing" ? part.relationship : OFFICE_REL_NS + "/" + part.relationship}" Target="${escapeXml(part.path.slice("word/".length))}"/>`;
    }
  }
  for (const chart of charts) {
    rels += `<Relationship Id="${chart.rId}" Type="${OFFICE_REL_NS}/chart" Target="${escapeXml(chart.target)}"/>`;
  }
  for (const part of parts) {
    const relType = part.kind === "header" ? "header" : "footer";
    rels += `<Relationship Id="${part.relId}" Type="${OFFICE_REL_NS}/${relType}" Target="${part.path}"/>`;
  }
  if (hasFootnotes) {
    rels += `<Relationship Id="rIdFootnotes" Type="${OFFICE_REL_NS}/footnotes" Target="footnotes.xml"/>`;
  }
  if (hasEndnotes) {
    rels += `<Relationship Id="rIdEndnotes" Type="${OFFICE_REL_NS}/endnotes" Target="endnotes.xml"/>`;
  }
  if (hasComments) {
    rels += `<Relationship Id="rIdComments" Type="${OFFICE_REL_NS}/comments" Target="comments.xml"/>`;
    rels += `<Relationship Id="rIdCommentsExtended" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`;
  }
  if (commentMetadataParts) {
    for (const kind of Object.keys(
      COMMENT_METADATA_PARTS,
    ) as CommentMetadataKind[]) {
      if (!commentMetadataParts[kind]) {
        continue;
      }
      const spec = COMMENT_METADATA_PARTS[kind];
      rels += `<Relationship Id="${spec.relationshipId}" Type="${spec.relationshipType}" Target="${spec.path.slice("word/".length)}"/>`;
    }
  }
  if (hasFontTable) {
    rels += `<Relationship Id="rIdFontTable" Type="${OFFICE_REL_NS}/fontTable" Target="fontTable.xml"/>`;
  }
  if (hasTheme) {
    rels += `<Relationship Id="rIdTheme" Type="${OFFICE_REL_NS}/theme" Target="theme/theme1.xml"/>`;
  }
  if (hasGlossary) {
    rels += `<Relationship Id="rIdGlossary" Type="${OFFICE_REL_NS}/glossaryDocument" Target="glossary/document.xml"/>`;
  }
  if (hasBibliographySources) {
    rels += `<Relationship Id="rIdCustomXml" Type="${OFFICE_REL_NS}/customXml" Target="customXml/item1.xml"/>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_REL_NS}">${rels}</Relationships>`;
}

/** Write the original font parts and their relationships next to the font table. */
export function buildFontTableXml(
  fonts: EditorFontInfo[],
  zip?: JSZip,
): string {
  const relationships: string[] = [];
  const fontXml = fonts
    .map((font): string => {
      const children: string[] = [];
      if (font.altName)
        children.push(`<w:altName w:val="${escapeXml(font.altName)}"/>`);
      if (font.panose1)
        children.push(`<w:panose1 w:val="${escapeXml(font.panose1)}"/>`);
      if (font.charset)
        children.push(`<w:charset w:val="${escapeXml(font.charset)}"/>`);
      if (font.family)
        children.push(`<w:family w:val="${escapeXml(font.family)}"/>`);
      if (font.pitch)
        children.push(`<w:pitch w:val="${escapeXml(font.pitch)}"/>`);
      if (font.sig) {
        const attrs = Object.entries(font.sig)
          .map(([key, value]): string => `w:${key}="${escapeXml(value)}"`)
          .join(" ");
        if (attrs) children.push(`<w:sig ${attrs}/>`);
      }
      for (const [style, tag] of embeddedFontTags) {
        const face = font.embedded?.faces[style];
        if (!face || !zip) continue;
        const id = `rId${relationships.length + 1}`;
        const extension = face.fontKey ? "odttf" : (face.format ?? "ttf");
        const path = `fonts/font${relationships.length + 1}.${extension}`;
        zip.file("word/" + path, face.data, { base64: true });
        relationships.push(
          `<Relationship Id="${id}" Type="${OFFICE_REL_NS}/font" Target="${path}"/>`,
        );
        const key = face.fontKey
          ? ` w:fontKey="${escapeXml(face.fontKey)}"`
          : "";
        const subset = face.subsetted
          ? ` w:subsetted="${escapeXml(face.subsetted)}"`
          : "";
        children.push(`<w:${tag} r:id="${id}"${key}${subset}/>`);
      }
      return `<w:font w:name="${escapeXml(font.name)}">${children.join("")}</w:font>`;
    })
    .join("");
  if (relationships.length) {
    zip?.file(
      "word/_rels/fontTable.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_REL_NS}">${relationships.join("")}</Relationships>`,
    );
  }
  const ns = relationships.length ? ` xmlns:r="${OFFICE_REL_NS}"` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts xmlns:w="${WORD_NS}"${ns}>${fontXml}</w:fonts>`;
}

const NOTE_NUMBER_FORMATS: Record<
  NonNullable<EditorFootnoteSettings["numberFormat"]>,
  string
> = {
  decimal: "decimal",
  lowerRoman: "lowerRoman",
  upperRoman: "upperRoman",
  lowerLetter: "lowerLetter",
  upperLetter: "upperLetter",
  symbol: "symbol",
};

const NOTE_RESTARTS: Record<
  NonNullable<EditorFootnoteSettings["restart"]>,
  string
> = {
  continuous: "continuous",
  eachSection: "eachSect",
  eachPage: "eachPage",
};

const NOTE_POSITIONS: Record<
  NonNullable<EditorFootnoteSettings["position"]>,
  string
> = {
  pageBottom: "pageBottom",
  beneathText: "beneathText",
  sectEnd: "sectEnd",
  docEnd: "docEnd",
};

export function serializeNoteSettings(
  tagName: "footnotePr" | "endnotePr",
  settings: EditorFootnoteSettings | undefined,
): string | null {
  if (!settings) return null;
  const parts: string[] = [];
  if (settings.position) {
    parts.push(`<w:pos w:val="${NOTE_POSITIONS[settings.position]}"/>`);
  }
  if (settings.numberFormat) {
    parts.push(
      `<w:numFmt w:val="${NOTE_NUMBER_FORMATS[settings.numberFormat]}"/>`,
    );
  }
  if (settings.startAt !== undefined) {
    parts.push(`<w:numStart w:val="${Math.max(1, settings.startAt)}"/>`);
  }
  if (settings.restart) {
    parts.push(`<w:numRestart w:val="${NOTE_RESTARTS[settings.restart]}"/>`);
  }
  return parts.length > 0
    ? `<w:${tagName}>${parts.join("")}</w:${tagName}>`
    : null;
}

export interface HyphenationSettingsXml {
  autoHyphenation?: boolean;
  consecutiveHyphenLimit?: number;
  hyphenationZone?: number;
  doNotHyphenateCaps?: boolean;
}

export const ATTACHED_TEMPLATE_RELATIONSHIP_ID = "rIdAttachedTemplate";

export function buildSettingsRelationshipsXml(
  attachedTemplate: string,
): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_REL_NS}"><Relationship Id="${ATTACHED_TEMPLATE_RELATIONSHIP_ID}" Type="${OFFICE_REL_NS}/attachedTemplate" Target="${escapeXml(attachedTemplate)}" TargetMode="External"/></Relationships>`;
}

function serializeMathSettings(math: EditorMathSettings): string {
  const parts: string[] = [];
  const val = (name: string, value: string): string =>
    `<m:${name} m:val="${escapeXml(value)}"/>`;
  if (math.mathFont) parts.push(val("mathFont", math.mathFont));
  if (math.brkBin) parts.push(val("brkBin", math.brkBin));
  if (math.brkBinSub) parts.push(val("brkBinSub", math.brkBinSub));
  if (math.smallFrac !== undefined)
    parts.push(val("smallFrac", math.smallFrac ? "1" : "0"));
  if (math.dispDef !== undefined)
    parts.push(val("dispDef", math.dispDef ? "1" : "0"));
  const measure = (name: string, value: number | undefined): void => {
    if (value === undefined || !Number.isFinite(value)) return;
    parts.push(val(name, String(Math.round(value * 20))));
  };
  measure("lMargin", math.lMargin);
  measure("rMargin", math.rMargin);
  if (math.defJc) parts.push(val("defJc", math.defJc));
  measure("preSp", math.preSp);
  measure("postSp", math.postSp);
  measure("interSp", math.interSp);
  measure("intraSp", math.intraSp);
  if (math.wrapRight) {
    parts.push("<m:wrapRight/>");
  } else {
    measure("wrapIndent", math.wrapIndent);
  }
  if (math.intLim) parts.push(val("intLim", math.intLim));
  if (math.naryLim) parts.push(val("naryLim", math.naryLim));
  return parts.length > 0 ? `<m:mathPr>${parts.join("")}</m:mathPr>` : "";
}

const HEX_IDENTIFIER_PATTERN = /^[0-9A-Fa-f]{1,32}$/;

function isExportableHexIdentifier(value: string | undefined): value is string {
  return typeof value === "string" && HEX_IDENTIFIER_PATTERN.test(value);
}

export function buildSettingsXml(
  hasEvenAndOddHeaders: boolean,
  defaultTabStop?: number,
  footnoteSettings?: EditorFootnoteSettings,
  endnoteSettings?: EditorFootnoteSettings,
  allowSpaceOfSameStyleInTable?: boolean,
  doNotUseHTMLParagraphAutoSpacing?: boolean,
  hyphenation?: HyphenationSettingsXml,
  documentVariables?: Readonly<Record<string, string>>,
  documentProtectionXml?: string,
  mailMergeXml?: string,
  mirrorMargins?: boolean,
  adjustLineHeightInTable?: boolean,
  compatibilityMode?: number,
  doNotExpandShiftReturn?: boolean,
  gutterAtTop?: boolean,
  trackRevisions?: boolean,
  doNotTrackMoves?: boolean,
  hideSpellingErrors?: boolean,
  hideGrammaticalErrors?: boolean,
  zoomPercent?: number,
  decimalSymbol?: string,
  listSeparator?: string,
  removePersonalInformation?: boolean,
  removeDateAndTime?: boolean,
  attachedTemplate?: string,
  linkStyles?: boolean,
  themeFontLang?: { val?: string; eastAsia?: string; bidi?: string },
  clrSchemeMapping?: Record<string, string>,
  zoomFitMode?: EditorZoomFitMode,
  math?: EditorMathSettings,
  characterSpacingControl?: string,
  displayBackgroundShape?: boolean,
  drawingGridHorizontalSpacing?: number,
  drawingGridVerticalSpacing?: number,
  proofState?: {
    spelling?: "clean" | "dirty";
    grammar?: "clean" | "dirty";
  },
  rsidRoot?: string,
  rsids?: string[],
  docId?: string,
): string {
  const parts: string[] = [];
  const zoomAttrs: string[] = [];
  if (zoomPercent !== undefined && isExportableZoomPercent(zoomPercent)) {
    zoomAttrs.push(`w:percent="${zoomPercent}"`);
  }
  if (zoomFitMode) zoomAttrs.push(`w:val="${zoomFitMode}"`);
  if (zoomAttrs.length > 0) {
    parts.push(`<w:zoom ${zoomAttrs.join(" ")}/>`);
  }
  // CT_Settings order: privacy flags follow zoom, before other settings.
  // Disabled flags are omitted, matching Word's own save behavior.
  if (removePersonalInformation) {
    parts.push("<w:removePersonalInformation/>");
  }
  if (removeDateAndTime) {
    parts.push("<w:removeDateAndTime/>");
  }
  if (displayBackgroundShape) {
    parts.push("<w:displayBackgroundShape/>");
  }
  // CT_Settings order: mirrorMargins precedes documentProtection.
  if (mirrorMargins) parts.push("<w:mirrorMargins/>");
  if (attachedTemplate) {
    parts.push(
      `<w:attachedTemplate r:id="${ATTACHED_TEMPLATE_RELATIONSHIP_ID}"/>`,
    );
  }
  if (linkStyles) parts.push("<w:linkStyles/>");
  if (hideSpellingErrors !== undefined)
    parts.push(`<w:hideSpellingErrors w:val="${Number(hideSpellingErrors)}"/>`);
  if (hideGrammaticalErrors !== undefined)
    parts.push(
      `<w:hideGrammaticalErrors w:val="${Number(hideGrammaticalErrors)}"/>`,
    );
  if (proofState) {
    const proofAttrs = [
      proofState.spelling === "clean" || proofState.spelling === "dirty"
        ? `w:spelling="${proofState.spelling}"`
        : "",
      proofState.grammar === "clean" || proofState.grammar === "dirty"
        ? `w:grammar="${proofState.grammar}"`
        : "",
    ].filter(Boolean);
    if (proofAttrs.length > 0) {
      parts.push(`<w:proofState ${proofAttrs.join(" ")}/>`);
    }
  }
  if (trackRevisions !== undefined)
    parts.push(`<w:trackRevisions w:val="${Number(trackRevisions)}"/>`);
  if (doNotTrackMoves !== undefined)
    parts.push(`<w:doNotTrackMoves w:val="${Number(doNotTrackMoves)}"/>`);
  if (documentProtectionXml) parts.push(documentProtectionXml);
  if (mailMergeXml) parts.push(mailMergeXml);
  const defaultTabStopTwips = pointsToTwips(defaultTabStop);
  if (
    defaultTabStopTwips !== null &&
    Number.isFinite(defaultTabStopTwips) &&
    defaultTabStopTwips > 0
  ) {
    parts.push(`<w:defaultTabStop w:val="${defaultTabStopTwips}"/>`);
  }
  if (hyphenation?.autoHyphenation) {
    parts.push("<w:autoHyphenation/>");
  }
  if (
    hyphenation?.consecutiveHyphenLimit !== undefined &&
    hyphenation.consecutiveHyphenLimit >= 0
  ) {
    parts.push(
      `<w:consecutiveHyphenLimit w:val="${hyphenation.consecutiveHyphenLimit}"/>`,
    );
  }
  const hyphenationZoneTwips = pointsToTwips(hyphenation?.hyphenationZone);
  if (hyphenationZoneTwips !== null) {
    parts.push(`<w:hyphenationZone w:val="${hyphenationZoneTwips}"/>`);
  }
  if (hyphenation?.doNotHyphenateCaps) {
    parts.push("<w:doNotHyphenateCaps/>");
  }
  const footnotePr = serializeNoteSettings("footnotePr", footnoteSettings);
  if (footnotePr) {
    parts.push(footnotePr);
  }
  const endnotePr = serializeNoteSettings("endnotePr", endnoteSettings);
  if (endnotePr) {
    parts.push(endnotePr);
  }
  if (hasEvenAndOddHeaders) {
    parts.push("<w:evenAndOddHeaders/>");
  }
  const drawingGridHorizontalSpacingTwips = pointsToTwips(
    drawingGridHorizontalSpacing,
  );
  if (drawingGridHorizontalSpacingTwips !== null) {
    parts.push(
      `<w:drawingGridHorizontalSpacing w:val="${drawingGridHorizontalSpacingTwips}"/>`,
    );
  }
  const drawingGridVerticalSpacingTwips = pointsToTwips(
    drawingGridVerticalSpacing,
  );
  if (drawingGridVerticalSpacingTwips !== null) {
    parts.push(
      `<w:drawingGridVerticalSpacing w:val="${drawingGridVerticalSpacingTwips}"/>`,
    );
  }
  if (gutterAtTop !== undefined) {
    parts.push(`<w:gutterAtTop w:val="${Number(gutterAtTop)}"/>`);
  }
  const compat = [
    doNotExpandShiftReturn === undefined
      ? ""
      : `<w:doNotExpandShiftReturn w:val="${Number(doNotExpandShiftReturn)}"/>`,
    allowSpaceOfSameStyleInTable ? "<w:allowSpaceOfSameStyleInTable/>" : "",
    doNotUseHTMLParagraphAutoSpacing === undefined
      ? ""
      : `<w:doNotUseHTMLParagraphAutoSpacing w:val="${Number(doNotUseHTMLParagraphAutoSpacing)}"/>`,
    adjustLineHeightInTable === false
      ? '<w:adjustLineHeightInTable w:val="0"/>'
      : "",
    compatibilityMode &&
    Number.isSafeInteger(compatibilityMode) &&
    compatibilityMode > 0
      ? `<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="${compatibilityMode}"/>`
      : "",
  ].join("");
  if (compat) parts.push(`<w:compat>${compat}</w:compat>`);
  parts.push(serializeDocumentVariables(documentVariables));
  const validRsidRoot = isExportableHexIdentifier(rsidRoot)
    ? rsidRoot
    : undefined;
  const validRsids = (rsids ?? []).filter(isExportableHexIdentifier);
  if (validRsidRoot || validRsids.length > 0) {
    const rsidChildren = [
      validRsidRoot ? `<w:rsidRoot w:val="${escapeXml(validRsidRoot)}"/>` : "",
      ...validRsids.map((rsid) => `<w:rsid w:val="${escapeXml(rsid)}"/>`),
    ].join("");
    parts.push(`<w:rsids>${rsidChildren}</w:rsids>`);
  }
  if (themeFontLang) {
    const attrs = [
      themeFontLang.val ? `w:val="${escapeXml(themeFontLang.val)}"` : "",
      themeFontLang.eastAsia
        ? `w:eastAsia="${escapeXml(themeFontLang.eastAsia)}"`
        : "",
      themeFontLang.bidi ? `w:bidi="${escapeXml(themeFontLang.bidi)}"` : "",
    ].filter(Boolean);
    if (attrs.length > 0) {
      parts.push(`<w:themeFontLang ${attrs.join(" ")}/>`);
    }
  }
  if (clrSchemeMapping && Object.keys(clrSchemeMapping).length > 0) {
    const attrs = Object.entries(clrSchemeMapping)
      .filter(([name, value]) => /^[A-Za-z0-9]+$/.test(name) && value)
      .map(([name, value]) => `w:${name}="${escapeXml(value)}"`);
    if (attrs.length > 0) {
      parts.push(`<w:clrSchemeMapping ${attrs.join(" ")}/>`);
    }
  }
  if (decimalSymbol) {
    parts.push(`<w:decimalSymbol w:val="${escapeXml(decimalSymbol)}"/>`);
  }
  if (listSeparator) {
    parts.push(`<w:listSeparator w:val="${escapeXml(listSeparator)}"/>`);
  }
  const mathXml = math ? serializeMathSettings(math) : "";
  if (mathXml) parts.push(mathXml);
  if (characterSpacingControl) {
    parts.push(
      `<w:characterSpacingControl w:val="${escapeXml(characterSpacingControl)}"/>`,
    );
  }
  const validDocId = isExportableHexIdentifier(docId) ? docId : undefined;
  if (validDocId) {
    parts.push(`<w14:docId w14:val="${escapeXml(validDocId)}"/>`);
  }
  const mathNamespace = mathXml
    ? ' xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'
    : "";
  const word14Namespace = validDocId
    ? ' xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14"'
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${WORD_NS}" xmlns:r="${OFFICE_REL_NS}"${mathNamespace}${word14Namespace}>${parts.join("")}</w:settings>`;
}

export function buildPartRelationshipsXml(
  images: DocContext["images"],
  hyperlinks: DocContext["hyperlinks"],
  charts: DocContext["charts"] = [],
  smartArts: DocContext["smartArts"] = [],
  relativePrefix = "",
): string {
  let rels = "";
  for (const hyperlink of hyperlinks) {
    rels += `<Relationship Id="${hyperlink.rId}" Type="${OFFICE_REL_NS}/hyperlink" Target="${escapeXml(hyperlink.href)}" TargetMode="External"/>`;
  }
  for (const img of images) {
    const targetMode = img.kind === "linked" ? ' TargetMode="External"' : "";
    const target =
      img.kind === "linked" ? img.target : relativePrefix + img.target;
    rels += `<Relationship Id="${img.rId}" Type="${OFFICE_REL_NS}/image" Target="${escapeXml(target)}"${targetMode}/>`;
  }
  for (const diagram of smartArts) {
    for (const part of diagram.parts) {
      rels += `<Relationship Id="${part.rId}" Type="${part.attribute === "drawing" ? part.relationship : OFFICE_REL_NS + "/" + part.relationship}" Target="${escapeXml(relativePrefix + part.path.slice("word/".length))}"/>`;
    }
  }
  for (const chart of charts) {
    rels += `<Relationship Id="${chart.rId}" Type="${OFFICE_REL_NS}/chart" Target="${escapeXml(relativePrefix + chart.target)}"/>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_REL_NS}">${rels}</Relationships>`;
}
