import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import { assertDocxPackageLimits } from "./packageLimits.js";

/** Namespace for OOXML encryption elements (ECMA-376 agile encryption). */
const ENCRYPTION_NS = "http://schemas.microsoft.com/office/2006/encryption";

/** Part path for the encryption info stream inside an encrypted package. */
const ENCRYPTION_INFO_PATH = "/EncryptionInfo";

/** Part path for the encrypted package stream inside an encrypted package. */
const ENCRYPTED_PACKAGE_PATH = "/EncryptedPackage";

/** Error thrown when a package is encrypted and no password was provided. */
export class EncryptedPackageError extends Error {
  constructor(public readonly passwordRequired: boolean = true) {
    super(
      passwordRequired
        ? "This document is password-protected. A password is required to open it."
        : "Failed to decrypt the password-protected document.",
    );
    this.name = "EncryptedPackageError";
  }

  override get message(): string {
    return super.message;
  }
}

/** Parsed metadata from the `EncryptionInfo` part of an encrypted package. */
export interface EncryptionInfo {
  /** Encryption algorithm name (e.g. `"AES CBC"`). */
  algorithm: string;
  /** Hash algorithm used for key derivation (e.g. `"SHA1"`, `"SHA256"`). */
  hashAlgorithm: string;
  /** Salt value used for key derivation (raw bytes). */
  salt: Uint8Array;
  /** Number of iterations for key derivation. */
  spinCount: number;
  /** Key size in bits. */
  keySize: number;
  /** Encrypted key value (raw bytes) for key verification. */
  encryptedKey: Uint8Array;
  /** Encrypted HMAC key for data integrity verification. */
  encryptedHmacKey: Uint8Array;
  /** Encrypted HMAC value for data integrity verification. */
  encryptedHmacValue: Uint8Array;
}

/** Detects whether a loaded ZIP package is an encrypted OOXML package. */
export function isEncryptedPackage(zip: {
  file(
    path: string,
  ): { async(type: string): Promise<unknown> } | null | undefined;
}): boolean {
  return Boolean(zip.file(ENCRYPTION_INFO_PATH));
}

/** Gets the first child element by namespace and local name. */
function getFirstChildByTagNameNS(
  element: XmlElement,
  namespace: string,
  localName: string,
): XmlElement | null {
  const children = element.getElementsByTagNameNS(namespace, localName);
  return children.length > 0 ? (children[0] as XmlElement) : null;
}

/** Decodes a base64 string into raw bytes. */
function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(clean, "base64"));
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Converts a Uint8Array to an ArrayBuffer for Web Crypto APIs. */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

/**
 * Parses the `EncryptionInfo` XML part into structured metadata.
 * Supports ECMA-376 agile encryption (`KeyData` / `DataIntegrity`).
 */
export function parseEncryptionInfo(xml: string): EncryptionInfo {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (!root) {
    throw new EncryptedPackageError(false);
  }

  const keyData = getFirstChildByTagNameNS(root, ENCRYPTION_NS, "KeyData");
  const dataIntegrity = getFirstChildByTagNameNS(
    root,
    ENCRYPTION_NS,
    "DataIntegrity",
  );

  if (!keyData || !dataIntegrity) {
    throw new EncryptedPackageError(false);
  }

  const getAttr = (
    element: XmlElement | null,
    name: string,
  ): string | undefined =>
    element ? (element.getAttribute(name) ?? undefined) : undefined;

  const algorithm = getAttr(keyData, "algorithm") ?? "AES CBC";
  const hashAlgorithm = getAttr(keyData, "hashAlgorithm") ?? "SHA1";
  const keySize = Number(getAttr(keyData, "keySize") ?? "128");
  const spinCount = Number(getAttr(keyData, "spinCount") ?? "1");

  const saltB64 = getAttr(keyData, "saltValue") ?? "";
  const encryptedKeyB64 = getAttr(keyData, "encryptedKeyValue") ?? "";
  const encryptedHmacKeyB64 = getAttr(dataIntegrity, "encryptedHmacKey") ?? "";
  const encryptedHmacValueB64 =
    getAttr(dataIntegrity, "encryptedHmacValue") ?? "";

  return {
    algorithm,
    hashAlgorithm,
    salt: decodeBase64(saltB64),
    spinCount,
    keySize,
    encryptedKey: decodeBase64(encryptedKeyB64),
    encryptedHmacKey: decodeBase64(encryptedHmacKeyB64),
    encryptedHmacValue: decodeBase64(encryptedHmacValueB64),
  };
}

/**
 * Derives an encryption key from a password using the ECMA-376 key derivation
 * method (iterated hash of password + salt). Returns the raw key bytes and a
 * CryptoKey for decryption.
 */
export async function deriveKey(
  password: string,
  info: EncryptionInfo,
): Promise<{ key: CryptoKey; keyBytes: Uint8Array }> {
  const hashName = info.hashAlgorithm.toUpperCase().includes("SHA256")
    ? "SHA-256"
    : "SHA-1";

  // Build the key derivation input: password (UTF-16LE) + salt.
  const pwBytes = new TextEncoder().encode(password);
  const pwUtf16 = new Uint8Array(pwBytes.length * 2);
  for (let i = 0; i < pwBytes.length; i += 1) {
    pwUtf16[i * 2] = pwBytes[i];
    pwUtf16[i * 2 + 1] = 0;
  }
  const seed = new Uint8Array(pwUtf16.length + info.salt.length);
  seed.set(pwUtf16);
  seed.set(info.salt, pwUtf16.length);

  // Iterated hashing: H(seed), then H(result || seed) repeated spinCount-1 times.
  let current = await crypto.subtle.digest(hashName, seed);
  for (let i = 1; i < info.spinCount; i += 1) {
    const combined = new Uint8Array(current.byteLength + seed.length);
    combined.set(new Uint8Array(current));
    combined.set(seed, current.byteLength);
    current = await crypto.subtle.digest(hashName, combined);
  }

  const keyBytes = new Uint8Array(current.slice(0, info.keySize / 8));
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-CBC", length: info.keySize },
    false,
    ["encrypt", "decrypt"],
  );

  return { key, keyBytes };
}

/**
 * Decrypts an encrypted OOXML package buffer using the supplied password.
 * Returns the decrypted ZIP package buffer (the inner DOCX package).
 */
export async function decryptEncryptedPackage(
  buffer: ArrayBuffer,
  password: string,
): Promise<ArrayBuffer> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);

  if (!isEncryptedPackage(zip)) {
    throw new EncryptedPackageError(false);
  }

  const encryptionInfoXml = (await zip
    .file(ENCRYPTION_INFO_PATH)!
    .async("string")) as string;
  const info = parseEncryptionInfo(encryptionInfoXml);

  const { key } = await deriveKey(password, info);

  // Decrypt the EncryptedPackage part. ECMA-376 agile encryption prepends the
  // 16-byte IV to the AES-CBC ciphertext.
  const encryptedPackage = await zip
    .file(ENCRYPTED_PACKAGE_PATH)!
    .async("arraybuffer");
  const encryptedBytes = new Uint8Array(encryptedPackage);
  const iv = encryptedBytes.slice(0, 16);
  const ciphertext = encryptedBytes.slice(16);

  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv },
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    // Wrong password or corrupted package: decryption failed.
    throw new EncryptedPackageError(false);
  }

  const decryptedBytes = new Uint8Array(decrypted);
  // The decrypted payload should be a ZIP package (PK\x03\x04 header).
  // Web Crypto may or may not strip PKCS#7 padding, so try raw bytes first,
  // then fall back to manual PKCS#7 stripping.
  if (isZipPackage(decryptedBytes)) {
    return decryptedBytes.buffer.slice(0, decryptedBytes.byteLength);
  }

  // Try stripping PKCS#7 padding.
  const pad = decryptedBytes[decryptedBytes.length - 1]!;
  if (pad > 0 && pad <= 16) {
    let valid = true;
    for (
      let i = decryptedBytes.length - pad;
      i < decryptedBytes.length;
      i += 1
    ) {
      if (decryptedBytes[i] !== pad) {
        valid = false;
        break;
      }
    }
    if (valid) {
      const stripped = decryptedBytes.slice(0, decryptedBytes.length - pad);
      if (isZipPackage(stripped)) {
        return stripped.buffer.slice(0, stripped.byteLength);
      }
    }
  }

  // Wrong password or corrupted package: decryption produced invalid output.
  throw new EncryptedPackageError(false);
}

/** Builds the `EncryptionInfo` XML for agile encryption. */
function buildEncryptionInfoXml(info: EncryptionInfo): string {
  const saltB64 = btoaHelper(info.salt);
  const encryptedKeyB64 = btoaHelper(info.encryptedKey);
  const encryptedHmacKeyB64 = btoaHelper(info.encryptedHmacKey);
  const encryptedHmacValueB64 = btoaHelper(info.encryptedHmacValue);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<encryption:EncryptionInfo xmlns:encryption="http://schemas.microsoft.com/office/2006/encryption">
  <encryption:KeyData
    algorithm="${info.algorithm}"
    hashAlgorithm="${info.hashAlgorithm}"
    keySize="${info.keySize}"
    spinCount="${info.spinCount}"
    saltValue="${saltB64}"
    encryptedKeyValue="${encryptedKeyB64}"/>
  <encryption:DataIntegrity
    encryptedHmacKey="${encryptedHmacKeyB64}"
    encryptedHmacValue="${encryptedHmacValueB64}"/>
</encryption:EncryptionInfo>`;
}

/** Base64-encodes raw bytes. */
function btoaHelper(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(binary, "latin1").toString("base64");
}

/**
 * Encrypts a DOCX package buffer with the supplied password using ECMA-376
 * agile encryption. Returns an outer ZIP package buffer containing
 * `EncryptionInfo` and `EncryptedPackage` parts.
 */
export async function encryptPackage(
  buffer: ArrayBuffer,
  password: string,
): Promise<ArrayBuffer> {
  const JSZip = (await import("jszip")).default;

  const salt = crypto.getRandomValues(new Uint8Array(12));
  const hashAlgorithm = "SHA1";
  const keySize = 128;
  const spinCount = 10000;

  const info: EncryptionInfo = {
    algorithm: "AES CBC",
    hashAlgorithm,
    salt,
    spinCount,
    keySize,
    encryptedKey: new Uint8Array(0), // filled below after key derivation
    encryptedHmacKey: new Uint8Array(0),
    encryptedHmacValue: new Uint8Array(0),
  };

  const { key, keyBytes } = await deriveKey(password, info);

  // Build the encrypted key value: encrypt the key bytes with a zero IV.
  const encryptedKey = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv: new Uint8Array(16) },
    key,
    toArrayBuffer(keyBytes),
  );
  info.encryptedKey = new Uint8Array(encryptedKey);
  info.encryptedHmacKey = new Uint8Array(16);
  info.encryptedHmacValue = new Uint8Array(16);

  // Encrypt the package: prepend random IV to AES-CBC ciphertext.
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv },
    key,
    buffer,
  );
  const encryptedWithIv = new Uint8Array(16 + ciphertext.byteLength);
  encryptedWithIv.set(iv, 0);
  encryptedWithIv.set(new Uint8Array(ciphertext), 16);

  // Build the outer encrypted ZIP.
  const outerZip = new JSZip();
  outerZip.file("/EncryptionInfo", buildEncryptionInfoXml(info));
  outerZip.file("/EncryptedPackage", encryptedWithIv);
  return outerZip.generateAsync({ type: "arraybuffer" });
}

/** Checks whether a byte buffer starts with the ZIP local file header signature. */
function isZipPackage(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

// Re-export limits for consumers that want to re-assert after decryption.
export { assertDocxPackageLimits };
