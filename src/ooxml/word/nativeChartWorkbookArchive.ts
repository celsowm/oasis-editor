import { strFromU8, strToU8 } from "fflate";
import {
  decodeBase64Bytes,
  encodeBase64Bytes,
  pathKey,
} from "./nativeChartWorkbookEncoding.js";

interface RawZipEntry {
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  method: number;
  modTime: number;
  modDate: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  diskStart: number;
  internalAttrs: number;
  externalAttrs: number;
  nameBytes: Uint8Array;
  localExtra: Uint8Array;
  centralExtra: Uint8Array;
  comment: Uint8Array;
  payload: Uint8Array;
}

export type NativeWorkbookPatchResult =
  | { kind: "ok"; workbookBase64: string }
  | { kind: "unsupported"; reason: string };

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const MAX_ZIP32 = 0xffffffff;

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function writeU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

const CRC_TABLE: Uint32Array = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatParts(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function decodeEntryName(
  nameBytes: Uint8Array,
  flags: number,
): string | undefined {
  if ((flags & 0x0800) === 0) {
    for (const byte of nameBytes) {
      if (byte >= 0x80) return undefined;
    }
  }
  try {
    return strFromU8(nameBytes);
  } catch {
    return undefined;
  }
}

function parseRawZipEntries(
  bytes: Uint8Array,
):
  | { kind: "ok"; entries: RawZipEntry[] }
  | { kind: "unsupported"; reason: string } {
  if (bytes.length < 22) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
    if (readU32(bytes, offset) === ZIP_EOCD_SIGNATURE) {
      const commentLength = readU16(bytes, offset + 20);
      if (offset + 22 + commentLength === bytes.length) {
        eocdOffset = offset;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const diskNumber = readU16(bytes, eocdOffset + 4);
  const centralDisk = readU16(bytes, eocdOffset + 6);
  const entriesOnDisk = readU16(bytes, eocdOffset + 8);
  const totalEntries = readU16(bytes, eocdOffset + 10);
  const centralSize = readU32(bytes, eocdOffset + 12);
  const centralOffset = readU32(bytes, eocdOffset + 16);
  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0xffff ||
    centralSize === MAX_ZIP32 ||
    centralOffset === MAX_ZIP32 ||
    centralOffset + centralSize > eocdOffset
  ) {
    return { kind: "unsupported", reason: "unsupported-workbook-package" };
  }
  const entries: RawZipEntry[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > centralOffset + centralSize) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (readU32(bytes, cursor) !== ZIP_CENTRAL_SIGNATURE) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const versionMadeBy = readU16(bytes, cursor + 4);
    const versionNeeded = readU16(bytes, cursor + 6);
    const flags = readU16(bytes, cursor + 8);
    const method = readU16(bytes, cursor + 10);
    const modTime = readU16(bytes, cursor + 12);
    const modDate = readU16(bytes, cursor + 14);
    const crc = readU32(bytes, cursor + 16);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const diskStart = readU16(bytes, cursor + 34);
    const internalAttrs = readU16(bytes, cursor + 36);
    const externalAttrs = readU32(bytes, cursor + 38);
    const localHeaderOffset = readU32(bytes, cursor + 42);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if (end > centralOffset + centralSize) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (
      diskStart !== 0 ||
      (flags & 0x0001) !== 0 ||
      (flags & 0x0040) !== 0 ||
      compressedSize === MAX_ZIP32 ||
      uncompressedSize === MAX_ZIP32 ||
      localHeaderOffset === MAX_ZIP32
    ) {
      return { kind: "unsupported", reason: "unsupported-workbook-package" };
    }
    const nameBytes = bytes.slice(cursor + 46, cursor + 46 + nameLength);
    const centralExtra = bytes.slice(
      cursor + 46 + nameLength,
      cursor + 46 + nameLength + extraLength,
    );
    const comment = bytes.slice(cursor + 46 + nameLength + extraLength, end);
    if (localHeaderOffset + 30 > centralOffset) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (readU32(bytes, localHeaderOffset) !== ZIP_LOCAL_SIGNATURE) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const localNameLength = readU16(bytes, localHeaderOffset + 26);
    const localExtraLength = readU16(bytes, localHeaderOffset + 28);
    const localExtra = bytes.slice(
      localHeaderOffset + 30 + localNameLength,
      localHeaderOffset + 30 + localNameLength + localExtraLength,
    );
    const dataStart =
      localHeaderOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > centralOffset) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    entries.push({
      versionMadeBy,
      versionNeeded,
      flags,
      method,
      modTime,
      modDate,
      crc,
      compressedSize,
      uncompressedSize,
      diskStart,
      internalAttrs,
      externalAttrs,
      nameBytes,
      localExtra,
      centralExtra,
      comment,
      payload: bytes.slice(dataStart, dataStart + compressedSize),
    });
    cursor = end;
  }
  if (cursor !== centralOffset + centralSize) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  return { kind: "ok", entries };
}

function buildRawZip(entries: readonly RawZipEntry[]): Uint8Array | undefined {
  if (entries.length >= 0xffff) return undefined;
  const parts: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    if (
      entry.nameBytes.length > 0xffff ||
      entry.localExtra.length > 0xffff ||
      entry.centralExtra.length > 0xffff ||
      entry.comment.length > 0xffff ||
      entry.compressedSize > MAX_ZIP32 ||
      entry.uncompressedSize > MAX_ZIP32 ||
      offset > MAX_ZIP32
    ) {
      return undefined;
    }
    const local = new Uint8Array(
      30 + entry.nameBytes.length + entry.localExtra.length,
    );
    writeU32(local, 0, ZIP_LOCAL_SIGNATURE);
    writeU16(local, 4, entry.versionNeeded);
    writeU16(local, 6, entry.flags & ~0x0008);
    writeU16(local, 8, entry.method);
    writeU16(local, 10, entry.modTime);
    writeU16(local, 12, entry.modDate);
    writeU32(local, 14, entry.crc);
    writeU32(local, 18, entry.compressedSize);
    writeU32(local, 22, entry.uncompressedSize);
    writeU16(local, 26, entry.nameBytes.length);
    writeU16(local, 28, entry.localExtra.length);
    local.set(entry.nameBytes, 30);
    local.set(entry.localExtra, 30 + entry.nameBytes.length);
    parts.push(local, entry.payload);

    const central = new Uint8Array(
      46 +
        entry.nameBytes.length +
        entry.centralExtra.length +
        entry.comment.length,
    );
    writeU32(central, 0, ZIP_CENTRAL_SIGNATURE);
    writeU16(central, 4, entry.versionMadeBy);
    writeU16(central, 6, entry.versionNeeded);
    writeU16(central, 8, entry.flags & ~0x0008);
    writeU16(central, 10, entry.method);
    writeU16(central, 12, entry.modTime);
    writeU16(central, 14, entry.modDate);
    writeU32(central, 16, entry.crc);
    writeU32(central, 20, entry.compressedSize);
    writeU32(central, 24, entry.uncompressedSize);
    writeU16(central, 28, entry.nameBytes.length);
    writeU16(central, 30, entry.centralExtra.length);
    writeU16(central, 32, entry.comment.length);
    writeU16(central, 34, 0);
    writeU16(central, 36, entry.internalAttrs);
    writeU32(central, 38, entry.externalAttrs);
    writeU32(central, 42, offset);
    let cursor = 46;
    central.set(entry.nameBytes, cursor);
    cursor += entry.nameBytes.length;
    central.set(entry.centralExtra, cursor);
    cursor += entry.centralExtra.length;
    central.set(entry.comment, cursor);
    centralRecords.push(central);

    offset += local.length + entry.payload.length;
  }
  const centralDirectory = concatParts(centralRecords);
  if (offset > MAX_ZIP32 || centralDirectory.length > MAX_ZIP32) {
    return undefined;
  }
  const eocd = new Uint8Array(22);
  writeU32(eocd, 0, ZIP_EOCD_SIGNATURE);
  writeU16(eocd, 4, 0);
  writeU16(eocd, 6, 0);
  writeU16(eocd, 8, entries.length);
  writeU16(eocd, 10, entries.length);
  writeU32(eocd, 12, centralDirectory.length);
  writeU32(eocd, 16, offset);
  writeU16(eocd, 20, 0);
  return concatParts([...parts, centralDirectory, eocd]);
}

/**
 * Replace only the named ZIP entries in an XLSX package. Every untouched
 * entry keeps its original compressed bytes, local metadata and central
 * directory order; replacement entries are stored uncompressed so the
 * bounded patch never guesses an unrelated compression strategy.
 */
export function patchNativeWorkbookEntries(
  base64: string,
  updates: ReadonlyArray<{ path: string; xml: string }>,
): NativeWorkbookPatchResult {
  if (updates.length === 0) return { kind: "ok", workbookBase64: base64 };
  const bytes = decodeBase64Bytes(base64);
  if (!bytes || bytes.length === 0) {
    return { kind: "unsupported", reason: "invalid-workbook-base64" };
  }
  const parsed = parseRawZipEntries(bytes);
  if (parsed.kind !== "ok") return parsed;
  const replacements = new Map<string, Uint8Array>();
  for (const update of updates) {
    const path = pathKey(update.path);
    if (!path || replacements.has(path)) {
      return { kind: "unsupported", reason: "invalid-workbook-update" };
    }
    replacements.set(path, strToU8(update.xml));
  }
  const seen = new Set<string>();
  const nextEntries: RawZipEntry[] = [];
  for (const entry of parsed.entries) {
    const name = decodeEntryName(entry.nameBytes, entry.flags);
    if (name === undefined) {
      return { kind: "unsupported", reason: "unsupported-workbook-entry-name" };
    }
    if (name.replaceAll("\\", "/").endsWith("/")) {
      nextEntries.push(entry);
      continue;
    }
    const path = pathKey(name);
    if (!path || seen.has(path)) {
      return { kind: "unsupported", reason: "duplicate-workbook-entry" };
    }
    seen.add(path);
    const replacement = replacements.get(path);
    if (replacement) {
      nextEntries.push({
        ...entry,
        flags: entry.flags & ~0x0008,
        method: 0,
        crc: crc32(replacement),
        compressedSize: replacement.length,
        uncompressedSize: replacement.length,
        localExtra: new Uint8Array(0),
        centralExtra: new Uint8Array(0),
        payload: replacement,
      });
    } else {
      nextEntries.push(entry);
    }
  }
  for (const path of replacements.keys()) {
    if (!seen.has(path)) {
      return { kind: "unsupported", reason: "missing-workbook-entry" };
    }
  }
  const rebuilt = buildRawZip(nextEntries);
  if (!rebuilt) {
    return { kind: "unsupported", reason: "unsupported-workbook-package" };
  }
  return { kind: "ok", workbookBase64: encodeBase64Bytes(rebuilt) };
}
