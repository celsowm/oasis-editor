import type JSZip from "jszip";
import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorSignatureLinePreview,
  EditorSignatureLineRunData,
} from "@/core/model.js";
import type { AssetRegistry } from "../assetRegistry.js";
import { getRelationshipMetadata } from "../relationships.js";
import { findElementDeep } from "../xmlHelpers.js";
import { resolveOpcRelationshipTarget } from "@/ooxml/opc/packageXml.js";
import { vmlOfficeAttribute } from "@/ooxml/word/vmlHorizontalRule.js";
import { findVmlSignatureLineShape } from "@/ooxml/word/vmlSignatureLine.js";
import { loadEmbeddedImage, parseRelationshipId } from "./relationships.js";
import { parseVmlStyle, vmlFloatingLayout } from "./vmlStyle.js";

const DEFAULT_PROVIDER_ID = "{00000000-0000-0000-0000-000000000000}";

function parseVmlBoolean(
  value: string | null | undefined,
): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "t" || normalized === "true" || normalized === "1") {
    return true;
  }
  if (normalized === "f" || normalized === "false" || normalized === "0") {
    return false;
  }
  return undefined;
}

function trimmedOfficeAttribute(
  element: XmlElement,
  localName: string,
): string | undefined {
  const value = vmlOfficeAttribute(element, localName)?.trim();
  return value ? value : undefined;
}

async function parseSignatureLinePreview(
  shape: XmlElement,
  pict: XmlElement,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
): Promise<EditorSignatureLinePreview | undefined> {
  const imageData =
    findElementDeep(shape, "imagedata") ?? findElementDeep(pict, "imagedata");
  if (!imageData) {
    return undefined;
  }
  const relationshipId = parseRelationshipId(imageData);
  if (!relationshipId) {
    return undefined;
  }
  const metadata = getRelationshipMetadata(relsMap, relationshipId);
  const rawTarget = metadata?.target ?? relsMap.get(relationshipId);
  if (!rawTarget) {
    return undefined;
  }
  if (metadata?.external || /^[a-z][a-z0-9+.-]*:/i.test(rawTarget)) {
    return { linkedSrc: rawTarget };
  }
  const resolvedTarget =
    metadata?.resolvedTarget ??
    resolveOpcRelationshipTarget("word/document.xml", rawTarget) ??
    rawTarget;
  const src = await loadEmbeddedImage(zip, assets, resolvedTarget);
  return src ? { src } : undefined;
}

/** Parse a `w:pict` VML signature line into editable run data. */
export async function parseVmlSignatureLine(
  pictElement: XmlElement,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
): Promise<EditorSignatureLineRunData | undefined> {
  const found = findVmlSignatureLineShape(pictElement);
  if (!found) {
    return undefined;
  }
  const { shape, signatureLine } = found;
  const style = parseVmlStyle(shape.getAttribute("style"));
  const width = Math.max(1, style.width ?? 192);
  const height = Math.max(1, style.height ?? 96);
  const alt = shape.getAttribute("alt")?.trim() || undefined;
  const preview = await parseSignatureLinePreview(
    shape,
    pictElement,
    zip,
    relsMap,
    assets,
  );
  const floating = vmlFloatingLayout(style);

  const id = trimmedOfficeAttribute(signatureLine, "id");
  const providerId =
    trimmedOfficeAttribute(signatureLine, "provid") ?? DEFAULT_PROVIDER_ID;
  const suggestedSigner = trimmedOfficeAttribute(
    signatureLine,
    "suggestedsigner",
  );
  const suggestedSignerTitle = trimmedOfficeAttribute(
    signatureLine,
    "suggestedsigner2",
  );
  const suggestedSignerEmail = trimmedOfficeAttribute(
    signatureLine,
    "suggestedsigneremail",
  );
  const signingInstructions = trimmedOfficeAttribute(
    signatureLine,
    "signinginstructions",
  );
  const signingInstructionsSet = parseVmlBoolean(
    vmlOfficeAttribute(signatureLine, "signinginstructionsset"),
  );
  const allowComments = parseVmlBoolean(
    vmlOfficeAttribute(signatureLine, "allowcomments"),
  );
  const showSignDate = parseVmlBoolean(
    vmlOfficeAttribute(signatureLine, "showsigndate"),
  );
  const additionalXml = trimmedOfficeAttribute(signatureLine, "addlxml");
  const signatureProviderUrl = trimmedOfficeAttribute(
    signatureLine,
    "sigprovurl",
  );

  return {
    ...(id ? { id } : {}),
    providerId,
    ...(suggestedSigner ? { suggestedSigner } : {}),
    ...(suggestedSignerTitle ? { suggestedSignerTitle } : {}),
    ...(suggestedSignerEmail ? { suggestedSignerEmail } : {}),
    ...(signingInstructions ? { signingInstructions } : {}),
    ...(signingInstructionsSet !== undefined ? { signingInstructionsSet } : {}),
    ...(allowComments !== undefined ? { allowComments } : {}),
    ...(showSignDate !== undefined ? { showSignDate } : {}),
    ...(additionalXml ? { additionalXml } : {}),
    ...(signatureProviderUrl ? { signatureProviderUrl } : {}),
    ...(alt ? { alt } : {}),
    width,
    height,
    ...(preview ? { preview } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(floating ? { floating } : {}),
  };
}
