import { docxTypeface } from "../typeface.js";
import { R_PR_CHILD_ORDER } from "@/ooxml/schemaOrder.js";
import { orderedPropertyFragments } from "../propertyFragmentOrder.js";
import type {
  EditorColorTransform,
  EditorGlow,
  EditorReflection,
  EditorTextFill,
  EditorTextOutline,
  EditorTextShadow,
  EditorTextStyle,
} from "@/core/model.js";
import {
  escapeXml,
  normalizeDocxColor,
  serializeShading,
  toHalfPoints,
} from "@/export/docx/xmlUtils.js";
import {
  DOCX_HIGHLIGHT_COLORS,
  DOCX_HIGHLIGHT_HEX_ALIASES,
  EMU_PER_PT,
  OOXML_PERCENT_DENOMINATOR,
  OOXML_ROTATION_UNITS,
} from "./constants.js";
import { serializeDocxBorderAttrs } from "@/export/docx/borders.js";
import {
  normalizeOpaqueRgbColor,
  parseHexColorToRgb255,
} from "@/core/color.js";
import { serializeRevisionMetadataAttributes } from "./revisionXml.js";

const MC_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006";

function serializeW14ColorTransforms(
  alpha: number | undefined,
  transforms: readonly EditorColorTransform[] | undefined,
): string {
  let xml = "";
  for (const transform of transforms ?? []) {
    if (transform.value === undefined) {
      xml += `<w14:${transform.type}/>`;
      continue;
    }
    const value =
      transform.type === "hueOff"
        ? Math.round(transform.value * OOXML_ROTATION_UNITS)
        : Math.round(transform.value * OOXML_PERCENT_DENOMINATOR);
    xml += `<w14:${transform.type} w14:val="${value}"/>`;
  }
  if (alpha !== undefined) {
    xml += `<w14:alpha w14:val="${Math.round(alpha * OOXML_PERCENT_DENOMINATOR)}"/>`;
  }
  return xml;
}

function serializeW14SrgbClr(data: {
  color: string;
  alpha?: number;
  baseColor?: string;
  transforms?: readonly EditorColorTransform[];
}): string {
  const hex = normalizeDocxColor(data.baseColor ?? data.color);
  const children = serializeW14ColorTransforms(data.alpha, data.transforms);
  return children
    ? `<w14:srgbClr w14:val="${hex}">${children}</w14:srgbClr>`
    : `<w14:srgbClr w14:val="${hex}"/>`;
}

function serializeW14SolidFillXml(data: {
  color: string;
  alpha?: number;
  baseColor?: string;
  transforms?: readonly EditorColorTransform[];
}): string {
  return `<w14:solidFill>${serializeW14SrgbClr(data)}</w14:solidFill>`;
}

function serializeW14FillXml(fill: EditorTextFill): string {
  if (fill.type === "solid") {
    return serializeW14SolidFillXml(fill);
  }
  const gsXml = fill.stops
    .map((s): string => {
      const pos = Math.round(s.position * OOXML_PERCENT_DENOMINATOR);
      return `<w14:gs w14:pos="${pos}">` + serializeW14SrgbClr(s) + `</w14:gs>`;
    })
    .join("");
  const angVal = Math.round((fill.angle ?? 0) * OOXML_ROTATION_UNITS);
  return (
    `<w14:gradFill><w14:gsLst>${gsXml}</w14:gsLst>` +
    `<w14:lin w14:ang="${angVal}" w14:scaled="0"/></w14:gradFill>`
  );
}

function serializeTextFillMC(
  fill: EditorTextFill,
  fallbackColor: string | null,
): string {
  const fillXml = serializeW14FillXml(fill);
  const fbHex = normalizeDocxColor(fallbackColor ?? "000000");
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14"><w14:textFill>${fillXml}</w14:textFill></mc:Choice>` +
    `<mc:Fallback><w:color w:val="${fbHex}"/></mc:Fallback>` +
    `</mc:AlternateContent>`
  );
}

function serializeTextOutlineMC(outline: EditorTextOutline): string {
  const widthEmu = Math.round(Math.max(0, outline.widthPt) * EMU_PER_PT);
  const fillXml = outline.fill
    ? serializeW14FillXml(outline.fill)
    : outline.color
      ? serializeW14SolidFillXml({ color: outline.color })
      : "";
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14">` +
    `<w14:textOutline w14:w="${widthEmu}" w14:cap="flat" w14:cmpd="sng" w14:algn="ctr">` +
    fillXml +
    `</w14:textOutline>` +
    `</mc:Choice>` +
    `<mc:Fallback><w:outline/></mc:Fallback>` +
    `</mc:AlternateContent>`
  );
}

function serializeW14ColorEl(data: {
  color: string;
  alpha?: number;
  baseColor?: string;
  transforms?: readonly EditorColorTransform[];
}): string {
  return serializeW14SrgbClr(data);
}

function serializeTextShadowMC(shadow: EditorTextShadow): string {
  const blurEmu = Math.round(Math.max(0, shadow.blurPt) * EMU_PER_PT);
  const distEmu = Math.round(Math.max(0, shadow.distPt) * EMU_PER_PT);
  const dirVal = Math.round(shadow.dirDeg * OOXML_ROTATION_UNITS);
  const colorXml = serializeW14ColorEl(shadow);
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14">` +
    `<w14:shadow w14:blurRad="${blurEmu}" w14:dist="${distEmu}" w14:dir="${dirVal}" ` +
    `w14:sx="100000" w14:sy="100000" w14:kx="0" w14:ky="0" w14:algn="ctr">` +
    colorXml +
    `</w14:shadow>` +
    `</mc:Choice>` +
    `<mc:Fallback><w:shadow/></mc:Fallback>` +
    `</mc:AlternateContent>`
  );
}

function serializeGlowMC(glow: EditorGlow): string {
  const radEmu = Math.round(Math.max(0, glow.radiusPt) * EMU_PER_PT);
  const colorXml = serializeW14ColorEl(glow);
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14">` +
    `<w14:glow w14:rad="${radEmu}">${colorXml}</w14:glow>` +
    `</mc:Choice>` +
    `<mc:Fallback/>` +
    `</mc:AlternateContent>`
  );
}

function serializeReflectionMC(reflection: EditorReflection): string {
  const blurEmu = Math.round(Math.max(0, reflection.blurPt) * EMU_PER_PT);
  const stA = Math.round(reflection.startAlpha * OOXML_PERCENT_DENOMINATOR);
  const stPos = Math.round(reflection.startPos * OOXML_PERCENT_DENOMINATOR);
  const endA = Math.round(reflection.endAlpha * OOXML_PERCENT_DENOMINATOR);
  const endPos = Math.round(reflection.endPos * OOXML_PERCENT_DENOMINATOR);
  const distEmu = Math.round(Math.max(0, reflection.distPt) * EMU_PER_PT);
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14">` +
    `<w14:reflection w14:blurRad="${blurEmu}" w14:stA="${stA}" w14:stPos="${stPos}" ` +
    `w14:endA="${endA}" w14:endPos="${endPos}" w14:dist="${distEmu}" ` +
    `w14:dir="5400000" w14:fadeDir="5400000" w14:sx="100000" w14:sy="-100000" ` +
    `w14:kx="0" w14:ky="0" w14:algn="bl"/>` +
    `</mc:Choice>` +
    `<mc:Fallback/>` +
    `</mc:AlternateContent>`
  );
}

// Re-emit a preserved 3D blob (w14:scene3d / w14:props3d) verbatim, wrapped in
// mc:AlternateContent so non-w14 consumers degrade gracefully. The blob is
// self-contained (carries its own w14 namespace declaration from import).
function serialize3dBlobMC(blob: string): string {
  return (
    `<mc:AlternateContent xmlns:mc="${MC_NS}">` +
    `<mc:Choice Requires="w14">${blob}</mc:Choice>` +
    `<mc:Fallback/>` +
    `</mc:AlternateContent>`
  );
}

function pointsToSignedTwips(value: number | null | undefined): number | null {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 20);
}

function ligaturesToDocx(value: EditorTextStyle["ligatures"]): string | null {
  switch (value) {
    case "none":
      return "none";
    case "standard":
      return "standard";
    case "contextual":
      return "contextual";
    case "historical":
      return "historical";
    case "standardContextual":
      return "standardContextual";
    default:
      return null;
  }
}

function numberSpacingToDocx(
  value: EditorTextStyle["numberSpacing"],
): string | null {
  switch (value) {
    case "proportional":
      return "proportional";
    case "tabular":
      return "tabular";
    default:
      return null;
  }
}

function numberFormToDocx(value: EditorTextStyle["numberForm"]): string | null {
  switch (value) {
    case "lining":
      return "lining";
    case "oldStyle":
      return "oldStyle";
    default:
      return null;
  }
}

function stylisticSetToDocx(
  value: EditorTextStyle["stylisticSet"],
): string | null {
  if (typeof value !== "number" || value < 1 || value > 20) {
    return null;
  }
  return (1 << (value - 1)).toString(16).toUpperCase().padStart(8, "0");
}

const parseHexColor = parseHexColorToRgb255;

function normalizeHighlightForDocx(highlight: string): string {
  if (highlight in DOCX_HIGHLIGHT_COLORS) {
    return highlight;
  }

  const normalizedHex = (normalizeOpaqueRgbColor(highlight) ?? highlight)
    .trim()
    .replace(/^#/, "")
    .toLowerCase();
  const directAlias = DOCX_HIGHLIGHT_HEX_ALIASES[normalizedHex];
  if (directAlias) {
    return directAlias;
  }

  const rgb = parseHexColor(normalizedHex);
  if (!rgb) {
    return "yellow";
  }

  let bestName = "yellow";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [name, candidate] of Object.entries(DOCX_HIGHLIGHT_COLORS)) {
    const distance =
      (candidate[0] - rgb[0]) ** 2 +
      (candidate[1] - rgb[1]) ** 2 +
      (candidate[2] - rgb[2]) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestName = name;
    }
  }
  return bestName;
}

function serializeRunPropertyRevision(
  revision: NonNullable<EditorTextStyle["propertyRevision"]>,
): string {
  const {
    propertyRevision: _nestedRevision,
    styleId,
    ...previous
  } = revision.previous;
  const serialized = serializeRunProperties(previous);
  const inner = serialized
    ? serialized.slice("<w:rPr>".length, -"</w:rPr>".length)
    : "";
  const styleXml = styleId ? `<w:rStyle w:val="${escapeXml(styleId)}"/>` : "";
  return (
    `<w:rPrChange ${serializeRevisionMetadataAttributes(revision)}>` +
    `<w:rPr>${styleXml}${inner}</w:rPr></w:rPrChange>`
  );
}

export function serializeRunProperties(styles?: EditorTextStyle): string {
  if (!styles) {
    return "";
  }

  const parts: string[] = [];
  if (styles.styleId)
    parts.push(`<w:rStyle w:val="${escapeXml(styles.styleId)}"/>`);
  const toggle = (
    value: boolean | null | undefined,
    ...names: string[]
  ): void => {
    if (value == null) return;
    for (const name of names)
      parts.push(value ? `<w:${name}/>` : `<w:${name} w:val="0"/>`);
  };
  toggle(styles.bold, "b");
  toggle(styles.boldCs ?? styles.bold, "bCs");
  toggle(styles.italic, "i");
  toggle(styles.italicCs ?? styles.italic, "iCs");
  if (styles.underline) {
    const underlineVal = styles.underlineStyle ?? "single";
    const underlineColor = styles.underlineColor
      ? ` w:color="${normalizeDocxColor(styles.underlineColor, "auto")}"`
      : "";
    parts.push(`<w:u w:val="${escapeXml(underlineVal)}"${underlineColor}/>`);
  } else if (styles.underline === false) {
    parts.push('<w:u w:val="none"/>');
  }
  toggle(styles.strike, "strike");
  toggle(styles.doubleStrike, "dstrike");
  toggle(styles.outline, "outline");
  toggle(styles.shadow, "shadow");
  toggle(styles.emboss, "emboss");
  toggle(styles.imprint, "imprint");
  toggle(styles.smallCaps, "smallCaps");
  toggle(styles.allCaps, "caps");
  toggle(styles.hidden, "vanish");
  toggle(styles.noProof, "noProof");
  toggle(styles.webHidden, "webHidden");
  toggle(styles.specVanish, "specVanish");
  // `w:snapToGrid` defaults on; only emit an explicit-off override.
  if (styles.snapToGrid === false) parts.push('<w:snapToGrid w:val="0"/>');
  if (styles.textEffect) {
    parts.push(`<w:effect w:val="${escapeXml(styles.textEffect)}"/>`);
  }
  if (styles.textBorder) {
    parts.push(`<w:bdr ${serializeDocxBorderAttrs(styles.textBorder)}`);
  }
  if (
    styles.characterScale !== undefined &&
    styles.characterScale !== null &&
    Number.isFinite(styles.characterScale)
  ) {
    parts.push(
      `<w:w w:val="${Math.max(1, Math.round(styles.characterScale))}"/>`,
    );
  }
  if (
    styles.characterSpacing !== undefined &&
    styles.characterSpacing !== null
  ) {
    const spacing = pointsToSignedTwips(styles.characterSpacing);
    if (spacing !== null) parts.push(`<w:spacing w:val="${spacing}"/>`);
  }
  if (
    styles.baselineShift !== undefined &&
    styles.baselineShift !== null &&
    Number.isFinite(styles.baselineShift)
  ) {
    parts.push(`<w:position w:val="${Math.round(styles.baselineShift * 2)}"/>`);
  }
  if (
    styles.kerningThreshold !== undefined &&
    styles.kerningThreshold !== null &&
    Number.isFinite(styles.kerningThreshold)
  ) {
    parts.push(
      `<w:kern w:val="${Math.max(0, Math.round(styles.kerningThreshold * 2))}"/>`,
    );
  }
  const ligatures = ligaturesToDocx(styles.ligatures);
  if (ligatures) {
    parts.push(`<w14:ligatures w14:val="${ligatures}"/>`);
  }
  const numberSpacing = numberSpacingToDocx(styles.numberSpacing);
  if (numberSpacing) {
    parts.push(`<w14:numSpacing w14:val="${numberSpacing}"/>`);
  }
  const numberForm = numberFormToDocx(styles.numberForm);
  if (numberForm) {
    parts.push(`<w14:numForm w14:val="${numberForm}"/>`);
  }
  const stylisticSet = stylisticSetToDocx(styles.stylisticSet);
  if (stylisticSet) {
    parts.push(`<w14:stylisticSets w14:val="${stylisticSet}"/>`);
  }
  if (styles.contextualAlternates !== undefined) {
    parts.push(
      `<w14:cntxtAlts w14:val="${styles.contextualAlternates ? 1 : 0}"/>`,
    );
  }
  if (styles.superscript) {
    parts.push('<w:vertAlign w:val="superscript"/>');
  } else if (styles.subscript) {
    parts.push('<w:vertAlign w:val="subscript"/>');
  } else if (styles.superscript === false || styles.subscript === false) {
    parts.push('<w:vertAlign w:val="baseline"/>');
  }
  const fontAttrs: string[] = [];
  const fontFamilyAscii = styles.fontFamilyAscii ?? styles.fontFamily;
  const fontFamilyHAnsi = styles.fontFamilyHAnsi ?? styles.fontFamily;
  const fontFamilyCs = styles.fontFamilyCs ?? styles.fontFamily;
  if (fontFamilyAscii) {
    fontAttrs.push(`w:ascii="${escapeXml(docxTypeface(fontFamilyAscii))}"`);
  }
  if (fontFamilyHAnsi) {
    fontAttrs.push(`w:hAnsi="${escapeXml(docxTypeface(fontFamilyHAnsi))}"`);
  }
  if (styles.fontFamilyEastAsia) {
    fontAttrs.push(
      `w:eastAsia="${escapeXml(docxTypeface(styles.fontFamilyEastAsia))}"`,
    );
  }
  if (fontFamilyCs) {
    fontAttrs.push(`w:cs="${escapeXml(docxTypeface(fontFamilyCs))}"`);
  }
  if (fontAttrs.length > 0) {
    parts.push(`<w:rFonts ${fontAttrs.join(" ")}/>`);
  }
  const size =
    styles.fontSize !== undefined && styles.fontSize !== null
      ? toHalfPoints(styles.fontSize)
      : null;
  const sizeCs =
    styles.fontSizeCs !== undefined && styles.fontSizeCs !== null
      ? toHalfPoints(styles.fontSizeCs)
      : size;
  if (size !== null) parts.push(`<w:sz w:val="${size}"/>`);
  if (sizeCs !== null) parts.push(`<w:szCs w:val="${sizeCs}"/>`);
  if (styles.textFill) {
    const fallback =
      styles.textFill.type === "solid" ? styles.textFill.color : styles.color;
    parts.push(serializeTextFillMC(styles.textFill, fallback ?? null));
  } else if (styles.color) {
    parts.push(
      `<w:color w:val="${normalizeDocxColor(styles.color, "auto")}"/>`,
    );
  }
  if (styles.textOutline) {
    parts.push(serializeTextOutlineMC(styles.textOutline));
  }
  if (styles.textShadow) {
    parts.push(serializeTextShadowMC(styles.textShadow));
  }
  if (styles.glow) {
    parts.push(serializeGlowMC(styles.glow));
  }
  if (styles.reflection) {
    parts.push(serializeReflectionMC(styles.reflection));
  }
  if (styles.scene3dXml) {
    parts.push(serialize3dBlobMC(styles.scene3dXml));
  }
  if (styles.props3dXml) {
    parts.push(serialize3dBlobMC(styles.props3dXml));
  }
  if (styles.highlight) {
    parts.push(
      `<w:highlight w:val="${escapeXml(normalizeHighlightForDocx(styles.highlight))}"/>`,
    );
  }
  if (styles.shading || styles.shadingPattern) {
    parts.push(
      serializeShading(styles.shading ?? undefined, styles.shadingPattern),
    );
  }
  if (
    styles.fitText !== undefined &&
    styles.fitText !== null &&
    Number.isFinite(styles.fitText)
  ) {
    const twips = pointsToSignedTwips(styles.fitText);
    if (twips !== null && twips > 0) {
      parts.push(`<w:fitText w:val="${twips}"/>`);
    }
  }
  toggle(styles.rtl, "rtl");
  toggle(styles.complexScript, "cs");
  if (styles.emphasisMark) {
    parts.push(`<w:em w:val="${escapeXml(styles.emphasisMark)}"/>`);
  }
  if (styles.language) {
    const attrs: string[] = [];
    if (styles.language.value) {
      attrs.push(`w:val="${escapeXml(styles.language.value)}"`);
    }
    if (styles.language.eastAsia) {
      attrs.push(`w:eastAsia="${escapeXml(styles.language.eastAsia)}"`);
    }
    if (styles.language.bidi) {
      attrs.push(`w:bidi="${escapeXml(styles.language.bidi)}"`);
    }
    if (attrs.length > 0) {
      parts.push(`<w:lang ${attrs.join(" ")}/>`);
    }
  }

  if (styles.eastAsianLayout) {
    const eal = styles.eastAsianLayout;
    const attrs: string[] = [];
    if (eal.combine !== undefined) {
      attrs.push(`w:combine="${Number(eal.combine)}"`);
    }
    if (eal.combineBrackets !== undefined && eal.combineBrackets !== null) {
      attrs.push(`w:combineBrackets="${escapeXml(eal.combineBrackets)}"`);
    }
    if (eal.vert !== undefined) {
      attrs.push(`w:vert="${Number(eal.vert)}"`);
    }
    if (eal.vertCompress !== undefined) {
      attrs.push(`w:vertCompress="${Number(eal.vertCompress)}"`);
    }
    if (attrs.length > 0) {
      parts.push(`<w:eastAsianLayout ${attrs.join(" ")}/>`);
    }
  }

  if (styles.propertyRevision) {
    parts.push(serializeRunPropertyRevision(styles.propertyRevision));
  }

  return parts.length > 0
    ? `<w:rPr>${orderedPropertyFragments(parts, R_PR_CHILD_ORDER)}</w:rPr>`
    : "";
}
