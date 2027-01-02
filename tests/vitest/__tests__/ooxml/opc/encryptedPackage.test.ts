import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  decryptEncryptedPackage,
  deriveKey,
  encryptPackage,
  EncryptedPackageError,
  isEncryptedPackage,
  parseEncryptionInfo,
} from "@/ooxml/opc/encryptedPackage.js";

const ENCRYPTION_INFO_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<encryption:EncryptionInfo xmlns:encryption="http://schemas.microsoft.com/office/2006/encryption">
  <encryption:KeyData
    algorithm="AES CBC"
    hashAlgorithm="SHA1"
    keySize="128"
    spinCount="1"
    saltValue="AAAAAAAAAAAAAAAAAAAAAA=="
    encryptedKeyValue="AAAAAAAAAAAAAAAAAAAAAA=="/>
  <encryption:DataIntegrity
    encryptedHmacKey="AAAAAAAAAAAAAAAAAAAAAA=="
    encryptedHmacValue="AAAAAAAAAAAAAAAAAAAAAA=="/>
</encryption:EncryptionInfo>`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("encrypted package", () => {
  describe("isEncryptedPackage", () => {
    it("returns true when zip contains EncryptionInfo part", () => {
      const zip = new JSZip();
      zip.file("/EncryptionInfo", "<xml/>");
      expect(isEncryptedPackage(zip)).toBe(true);
    });

    it("returns false for normal zip", () => {
      const zip = new JSZip();
      zip.file("word/document.xml", "<xml/>");
      expect(isEncryptedPackage(zip)).toBe(false);
    });
  });

  describe("parseEncryptionInfo", () => {
    it("parses agile encryption metadata", () => {
      const info = parseEncryptionInfo(ENCRYPTION_INFO_XML);
      expect(info.algorithm).toBe("AES CBC");
      expect(info.hashAlgorithm).toBe("SHA1");
      expect(info.keySize).toBe(128);
      expect(info.spinCount).toBe(1);
      expect(info.salt.length).toBeGreaterThan(0);
      expect(info.encryptedKey.length).toBeGreaterThan(0);
      expect(info.encryptedHmacKey.length).toBeGreaterThan(0);
      expect(info.encryptedHmacValue.length).toBeGreaterThan(0);
    });

    it("throws on missing KeyData", () => {
      const xml = `<root xmlns="http://schemas.microsoft.com/office/2006/encryption"><DataIntegrity/></root>`;
      expect(() => parseEncryptionInfo(xml)).toThrow(EncryptedPackageError);
    });
  });

  describe("deriveKey", () => {
    it("derives a key from password and encryption info", async () => {
      const info = parseEncryptionInfo(ENCRYPTION_INFO_XML);
      const { key, keyBytes } = await deriveKey("test-password", info);
      expect(key).toBeDefined();
      expect(keyBytes.length).toBe(16); // 128 bits / 8
    });

    it("derives different keys for different passwords", async () => {
      const info = parseEncryptionInfo(ENCRYPTION_INFO_XML);
      const { keyBytes: a } = await deriveKey("password-a", info);
      const { keyBytes: b } = await deriveKey("password-b", info);
      expect(a).not.toEqual(b);
    });
  });

  describe("decryptEncryptedPackage", () => {
    it("throws EncryptedPackageError when no password for encrypted package", async () => {
      const zip = new JSZip();
      zip.file("/EncryptionInfo", ENCRYPTION_INFO_XML);
      zip.file("/EncryptedPackage", new Uint8Array([1, 2, 3]));
      const buffer = await zip.generateAsync({ type: "arraybuffer" });

      await expect(
        decryptEncryptedPackage(buffer, ""),
      ).rejects.toThrow(EncryptedPackageError);
    });

    it("round-trips encryption and decryption", async () => {
      // Build the inner ZIP (the actual DOCX package).
      const innerZip = new JSZip();
      innerZip.file("word/document.xml", "<w:document/>");
      innerZip.file("[Content_Types].xml", "<Types/>");
      const innerBuffer = await innerZip.generateAsync({
        type: "arraybuffer",
      });

      // Encrypt the inner buffer with a known password.
      const info = parseEncryptionInfo(ENCRYPTION_INFO_XML);
      const { key } = await deriveKey("secret-password", info);

      // ECMA-376 agile encryption: IV (16 bytes) prepended to AES-CBC ciphertext.
      const iv = crypto.getRandomValues(new Uint8Array(16));
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-CBC", iv },
        key,
        innerBuffer,
      );
      const encryptedWithIv = new Uint8Array(16 + ciphertext.byteLength);
      encryptedWithIv.set(iv, 0);
      encryptedWithIv.set(new Uint8Array(ciphertext), 16);

      // Build the outer encrypted ZIP.
      const outerZip = new JSZip();
      outerZip.file("/EncryptionInfo", ENCRYPTION_INFO_XML);
      outerZip.file("/EncryptedPackage", encryptedWithIv);
      const outerBuffer = await outerZip.generateAsync({
        type: "arraybuffer",
      });

      // Decrypt and verify we get back the inner ZIP.
      const decrypted = await decryptEncryptedPackage(
        outerBuffer,
        "secret-password",
      );
      const decryptedZip = await JSZip.loadAsync(decrypted);
      const docXml = await decryptedZip.file("word/document.xml")!.async(
        "string",
      );
      expect(docXml).toBe("<w:document/>");
      const contentTypes = await decryptedZip.file("[Content_Types].xml")!.async(
        "string",
      );
      expect(contentTypes).toBe("<Types/>");
    });

    it("throws on wrong password", async () => {
      const innerZip = new JSZip();
      innerZip.file("word/document.xml", "<w:document/>");
      const innerBuffer = await innerZip.generateAsync({ type: "arraybuffer" });

      const info = parseEncryptionInfo(ENCRYPTION_INFO_XML);
      const { key } = await deriveKey("secret-password", info);

      const iv = crypto.getRandomValues(new Uint8Array(16));
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-CBC", iv },
        key,
        innerBuffer,
      );
      const encryptedWithIv = new Uint8Array(16 + ciphertext.byteLength);
      encryptedWithIv.set(iv, 0);
      encryptedWithIv.set(new Uint8Array(ciphertext), 16);

      const outerZip = new JSZip();
      outerZip.file("/EncryptionInfo", ENCRYPTION_INFO_XML);
      outerZip.file("/EncryptedPackage", encryptedWithIv);
      const outerBuffer = await outerZip.generateAsync({
        type: "arraybuffer",
      });

      // Give the test loop a turn so crypto operations complete.
      await sleep(0);

      await expect(
        decryptEncryptedPackage(outerBuffer, "wrong-password"),
      ).rejects.toThrow(EncryptedPackageError);
    });

    it("export encryptPackage produces a package decryptable by decryptEncryptedPackage", async () => {
      const innerZip = new JSZip();
      innerZip.file("word/document.xml", "<w:document/>");
      const innerBuffer = await innerZip.generateAsync({ type: "arraybuffer" });

      const encrypted = await encryptPackage(innerBuffer, "export-secret");
      const decrypted = await decryptEncryptedPackage(
        encrypted,
        "export-secret",
      );
      const decryptedZip = await JSZip.loadAsync(decrypted);
      const docXml = await decryptedZip.file("word/document.xml")!.async(
        "string",
      );
      expect(docXml).toBe("<w:document/>");
    });

    it("export encryptPackage rejects wrong password on decryption", async () => {
      const innerZip = new JSZip();
      innerZip.file("word/document.xml", "<w:document/>");
      const innerBuffer = await innerZip.generateAsync({ type: "arraybuffer" });

      const encrypted = await encryptPackage(innerBuffer, "export-secret");

      await expect(
        decryptEncryptedPackage(encrypted, "wrong-secret"),
      ).rejects.toThrow(EncryptedPackageError);
    });
  });
});
