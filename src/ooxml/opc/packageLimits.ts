import type JSZip from "jszip";

/** Bounded-resource limits applied to every untrusted DOCX/Flat OPC package. */
export const DOCX_PACKAGE_LIMITS = {
  maxEntries: 10_000,
  maxPartBytes: 64 * 1024 * 1024,
  maxTotalUncompressedBytes: 256 * 1024 * 1024,
  maxPathLength: 512,
} as const;

interface ZipEntryWithSize {
  name: string;
  dir?: boolean;
  _data?: { uncompressedSize?: number };
}

/**
 * Rejects ZIP packages whose entry count, names, or declared uncompressed
 * sizes exceed the importer budget. The check uses JSZip's loaded metadata
 * before any part is decoded into the editor model.
 */
export function assertDocxPackageLimits(zip: JSZip): void {
  const entries = Object.values(zip.files) as ZipEntryWithSize[];
  if (entries.length > DOCX_PACKAGE_LIMITS.maxEntries) {
    throw new Error(
      `DOCX package exceeds the ${DOCX_PACKAGE_LIMITS.maxEntries}-entry limit.`,
    );
  }
  let total = 0;
  for (const entry of entries) {
    if (entry.dir) continue;
    const name = entry.name.replaceAll("\\", "/");
    if (
      name.length > DOCX_PACKAGE_LIMITS.maxPathLength ||
      name.startsWith("/") ||
      name.split("/").some((segment) => segment === "..")
    ) {
      throw new Error(
        `DOCX package contains an unsafe part path: ${entry.name}`,
      );
    }
    const declared = entry._data?.uncompressedSize;
    if (typeof declared === "number" && Number.isFinite(declared)) {
      if (declared > DOCX_PACKAGE_LIMITS.maxPartBytes) {
        throw new Error(
          `DOCX package part ${entry.name} exceeds the part size limit.`,
        );
      }
      total += declared;
      if (total > DOCX_PACKAGE_LIMITS.maxTotalUncompressedBytes) {
        throw new Error(
          "DOCX package exceeds the total uncompressed size limit.",
        );
      }
    }
  }
}
