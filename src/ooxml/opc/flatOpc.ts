import JSZip from "jszip";
import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import {
  normalizeOpcPartPath,
  parseOpcContentTypes,
  OPC_CONTENT_TYPES_PATH,
} from "./packageXml.js";
import { assertDocxPackageLimits } from "./packageLimits.js";
import {
  decryptEncryptedPackage,
  EncryptedPackageError,
  isEncryptedPackage,
} from "./encryptedPackage.js";

/** Microsoft Flat OPC (MS-OPC) package namespace. */
export const FLAT_OPC_PACKAGE_NS =
  "http://schemas.microsoft.com/office/2006/xmlPackage";

const MAX_FLAT_OPC_PARTS = 20_000;
const MAX_FLAT_OPC_PART_BYTES = 128 * 1024 * 1024;

function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

function startsWithXmlDeclaration(value: string): RegExpMatchArray | null {
  return value.match(/^\uFEFF?\s*<\?xml[\s\S]*?\?>\s*/i);
}

function childElements(parent: XmlElement): XmlElement[] {
  const elements: XmlElement[] = [];
  for (let index = 0; index < parent.childNodes.length; index += 1) {
    const child = parent.childNodes[index];
    if (child?.nodeType === 1) elements.push(child as XmlElement);
  }
  return elements;
}

function firstElementChild(parent: XmlElement): XmlElement | undefined {
  return childElements(parent)[0];
}

/**
 * Detects a Flat OPC XML package without trying to decode a ZIP container.
 * The check is intentionally cheap because binary DOCX buffers can be large.
 */
export function isFlatOpcBuffer(buffer: ArrayBuffer): boolean {
  const length = Math.min(buffer.byteLength, 4096);
  if (length <= 0) return false;
  // A ZIP starts with PK\x03\x04 (or other PK signatures), never an XML tag.
  const head = new Uint8Array(buffer, 0, Math.min(length, 8));
  if (head[0] === 0x50 && head[1] === 0x4b) return false;
  let sample: string;
  try {
    sample = new TextDecoder("utf-8", { fatal: false }).decode(
      new Uint8Array(buffer, 0, length),
    );
  } catch {
    return false;
  }
  const trimmed = sample.replace(/^\uFEFF/, "").trimStart();
  return (
    trimmed.startsWith("<") &&
    /<(?:[\w.-]+:)?package\b/i.test(trimmed) &&
    trimmed.includes(FLAT_OPC_PACKAGE_NS)
  );
}

/** Parses a Flat OPC XML document into the same JSZip view used by DOCX readers. */
export function parseFlatOpcPackage(xml: string): JSZip {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error(
      "Flat OPC package cannot contain DTD or entity declarations.",
    );
  }
  let document;
  try {
    document = new DOMParser().parseFromString(xml, "application/xml");
  } catch (error) {
    throw new Error(
      `Invalid Flat OPC XML package: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
  const root = document.documentElement;
  if (
    !root ||
    root.namespaceURI !== FLAT_OPC_PACKAGE_NS ||
    root.localName !== "package"
  ) {
    throw new Error("XML document is not a Flat OPC package.");
  }

  const zip = new JSZip();
  const parts = childElements(root).filter(
    (element) =>
      element.namespaceURI === FLAT_OPC_PACKAGE_NS &&
      element.localName === "part",
  );
  if (parts.length > MAX_FLAT_OPC_PARTS) {
    throw new Error(
      `Flat OPC package exceeds the ${MAX_FLAT_OPC_PARTS}-part limit.`,
    );
  }
  const seen = new Set<string>();
  const serializer = new XMLSerializer();
  for (const part of parts) {
    const nameAttribute =
      part.getAttributeNS(FLAT_OPC_PACKAGE_NS, "name") ??
      part.getAttribute("name");
    if (!nameAttribute) {
      throw new Error("Flat OPC package part is missing pkg:name.");
    }
    const path = normalizeOpcPartPath(nameAttribute);
    if (!path || path.includes("..") || seen.has(path)) {
      throw new Error(
        path.includes("..")
          ? `Unsafe Flat OPC part path: ${nameAttribute}`
          : `Duplicate or empty Flat OPC part path: ${nameAttribute}`,
      );
    }
    seen.add(path);
    const xmlData = childElements(part).find(
      (element) =>
        element.namespaceURI === FLAT_OPC_PACKAGE_NS &&
        element.localName === "xmlData",
    );
    const binaryData = childElements(part).find(
      (element) =>
        element.namespaceURI === FLAT_OPC_PACKAGE_NS &&
        element.localName === "binaryData",
    );
    if (xmlData) {
      const child = firstElementChild(xmlData);
      if (!child) {
        zip.file(path, "");
        continue;
      }
      const content = serializer.serializeToString(child);
      if (content.length > MAX_FLAT_OPC_PART_BYTES) {
        throw new Error(`Flat OPC part ${path} exceeds the size limit.`);
      }
      zip.file(path, content);
    } else if (binaryData) {
      const encoded = (binaryData.textContent ?? "").trim();
      const bytes = decodeBase64(encoded);
      if (bytes.byteLength > MAX_FLAT_OPC_PART_BYTES) {
        throw new Error(`Flat OPC part ${path} exceeds the size limit.`);
      }
      zip.file(path, bytes);
    } else {
      // A part without xmlData/binaryData is empty; retain it as an empty part
      // instead of inventing content the source did not carry.
      zip.file(path, new Uint8Array());
    }
  }
  return zip;
}

/**
 * Loads a DOCX ZIP package or expands a Flat OPC XML package to the same
 * in-memory ZIP representation. Every DOCX consumer uses this so Flat OPC
 * support is not limited to a single import entry point.
 *
 * When the package is password-encrypted (`EncryptionInfo` part present),
 * `password` is required to decrypt the inner package before it can be read.
 * Throws `EncryptedPackageError` when the package is encrypted and no
 * password (or a wrong password) is supplied.
 */
export async function loadDocxZip(
  buffer: ArrayBuffer,
  password?: string,
): Promise<JSZip> {
  if (isFlatOpcBuffer(buffer)) {
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    const zip = parseFlatOpcPackage(xml);
    assertDocxPackageLimits(zip);
    return zip;
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    // Not a valid ZIP container. A password-encrypted package where the
    // entire file is encrypted (not a ZIP wrapper) cannot be inspected
    // without decryption; try decrypting directly if a password is given.
    if (!password) {
      throw new EncryptedPackageError();
    }
    const decrypted = await decryptEncryptedPackage(buffer, password);
    return JSZip.loadAsync(decrypted);
  }
  assertDocxPackageLimits(zip);

  if (isEncryptedPackage(zip)) {
    if (!password) {
      throw new EncryptedPackageError();
    }
    const decrypted = await decryptEncryptedPackage(buffer, password);
    return JSZip.loadAsync(decrypted);
  }

  return zip;
}

/** Converts a Flat OPC package buffer to a ZIP-based DOCX buffer when needed. */
export async function normalizeDocxBuffer(
  buffer: ArrayBuffer,
): Promise<ArrayBuffer> {
  if (!isFlatOpcBuffer(buffer)) return buffer;
  const zip = await loadDocxZip(buffer);
  return zip.generateAsync({ type: "arraybuffer" });
}

function contentTypeFor(
  path: string,
  contentTypes: ReturnType<typeof parseOpcContentTypes>,
): string {
  if (path === OPC_CONTENT_TYPES_PATH) {
    return "application/vnd.openxmlformats-package.content-types+xml";
  }
  const override = contentTypes.overrides[path];
  if (override) return override;
  const extension = path.includes(".")
    ? path.slice(path.lastIndexOf(".") + 1).toLowerCase()
    : "";
  return contentTypes.defaults[extension] ?? "application/octet-stream";
}

function isXmlPart(path: string, contentType: string): boolean {
  return (
    path.endsWith(".xml") ||
    path.endsWith(".rels") ||
    contentType === "application/xml" ||
    contentType.endsWith("+xml")
  );
}

/**
 * Serializes a ZIP-backed DOCX package to a Flat OPC XML package. Binary parts
 * are Base64-encoded; XML parts keep their XML body verbatim (apart from the
 * per-part XML declaration, which Flat OPC represents through pkg:xmlData).
 */
export async function serializeZipAsFlatOpc(zip: JSZip): Promise<string> {
  const contentTypes = parseOpcContentTypes(
    await zip.file(OPC_CONTENT_TYPES_PATH)?.async("string"),
  );
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .sort((left, right) => left.name.localeCompare(right.name));
  const output: string[] = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<pkg:package xmlns:pkg="${FLAT_OPC_PACKAGE_NS}">`,
  ];
  for (const entry of entries) {
    const path = normalizeOpcPartPath(entry.name);
    const contentType = contentTypeFor(path, contentTypes);
    output.push(
      `<pkg:part pkg:name="/${escapeAttribute(path)}" pkg:contentType="${escapeAttribute(contentType)}">`,
    );
    if (isXmlPart(path, contentType)) {
      let xml = await entry.async("string");
      xml = xml.replace(/^\uFEFF/, "");
      const declaration = startsWithXmlDeclaration(xml);
      if (declaration) xml = xml.slice(declaration[0].length);
      output.push(`<pkg:xmlData>${xml}</pkg:xmlData>`);
    } else {
      const base64 = await entry.async("base64");
      output.push(`<pkg:binaryData>${escapeText(base64)}</pkg:binaryData>`);
    }
    output.push("</pkg:part>");
  }
  output.push("</pkg:package>");
  return output.join("");
}

/** Converts a ZIP-backed DOCX buffer into a Flat OPC XML document. */
export async function docxBufferToFlatOpc(
  buffer: ArrayBuffer,
): Promise<string> {
  return serializeZipAsFlatOpc(await loadDocxZip(buffer));
}
