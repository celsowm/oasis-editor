/**
 * Bounded reader for the sfnt `cmap` table, limited to the Unicode subtable
 * formats we need (4 and 12). It maps Unicode code points to glyph ids and is
 * used only to look up italic corrections, accent attachments and size
 * variants from the bundled math font's MATH table. Malformed subtables fail
 * closed by returning `undefined`.
 */

class Reader {
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get length(): number {
    return this.bytes.length;
  }

  u16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getUint16(offset);
  }

  i16(offset: number): number | undefined {
    if (offset < 0 || offset + 2 > this.bytes.length) return undefined;
    return this.view.getInt16(offset);
  }

  u32(offset: number): number | undefined {
    if (offset < 0 || offset + 4 > this.bytes.length) return undefined;
    return this.view.getUint32(offset);
  }
}

function readFormat4(
  reader: Reader,
  offset: number,
): Map<number, number> | undefined {
  const format = reader.u16(offset);
  const length = reader.u16(offset + 2);
  const segCountX2 = reader.u16(offset + 6);
  if (
    format !== 4 ||
    length === undefined ||
    segCountX2 === undefined ||
    segCountX2 === 0 ||
    segCountX2 % 2 !== 0 ||
    offset + length > reader.length
  ) {
    return undefined;
  }
  const segCount = segCountX2 / 2;
  const endBase = offset + 14;
  const startBase = endBase + segCountX2 + 2;
  const deltaBase = startBase + segCountX2;
  const rangeBase = deltaBase + segCountX2;
  const result = new Map<number, number>();
  for (let segment = 0; segment < segCount; segment += 1) {
    const end = reader.u16(endBase + segment * 2);
    const start = reader.u16(startBase + segment * 2);
    const delta = reader.i16(deltaBase + segment * 2);
    const rangeOffset = reader.u16(rangeBase + segment * 2);
    if (
      end === undefined ||
      start === undefined ||
      delta === undefined ||
      rangeOffset === undefined ||
      start > end
    ) {
      return undefined;
    }
    for (let code = start; code <= end; code += 1) {
      if (code === 0xffff) continue;
      let glyphId: number | undefined;
      if (rangeOffset === 0) {
        glyphId = (code + delta) & 0xffff;
      } else {
        const glyphOffset =
          rangeBase + segment * 2 + rangeOffset + (code - start) * 2;
        glyphId = reader.u16(glyphOffset);
        if (glyphId !== undefined && glyphId !== 0) {
          glyphId = (glyphId + delta) & 0xffff;
        }
      }
      if (glyphId !== undefined && glyphId !== 0) {
        result.set(code, glyphId);
      }
      if (result.size > 65536) return undefined;
    }
  }
  return result.size > 0 ? result : undefined;
}

function readFormat12(
  reader: Reader,
  offset: number,
): Map<number, number> | undefined {
  const format = reader.u16(offset);
  const length = reader.u32(offset + 4);
  const groupCount = reader.u32(offset + 12);
  if (
    format !== 12 ||
    length === undefined ||
    groupCount === undefined ||
    offset + length > reader.length
  ) {
    return undefined;
  }
  const result = new Map<number, number>();
  for (let index = 0; index < groupCount; index += 1) {
    const at = offset + 16 + index * 12;
    const start = reader.u32(at);
    const end = reader.u32(at + 4);
    const startGlyph = reader.u32(at + 8);
    if (
      start === undefined ||
      end === undefined ||
      startGlyph === undefined ||
      end < start ||
      end - start > 65536
    ) {
      return undefined;
    }
    for (let code = start; code <= end; code += 1) {
      result.set(code, startGlyph + (code - start));
    }
    if (result.size > 65536) return undefined;
  }
  return result.size > 0 ? result : undefined;
}

/**
 * Parse the best Unicode `cmap` subtable. Format 12 is preferred because it
 * covers supplementary planes; format 4 is the BMP fallback.
 */
export function parseUnicodeCmap(
  bytes: Uint8Array,
): Map<number, number> | undefined {
  const reader = new Reader(bytes);
  const version = reader.u16(0);
  const count = reader.u16(2);
  if (version !== 0 || count === undefined || count === 0) return undefined;
  const candidates: Array<{
    platform: number;
    encoding: number;
    offset: number;
  }> = [];
  for (let index = 0; index < count; index += 1) {
    const at = 4 + index * 8;
    const platform = reader.u16(at);
    const encoding = reader.u16(at + 2);
    const offset = reader.u32(at + 4);
    if (
      platform === undefined ||
      encoding === undefined ||
      offset === undefined
    ) {
      return undefined;
    }
    candidates.push({ platform, encoding, offset });
  }
  const ordered = [...candidates].sort((a, b) => {
    const rank = (entry: (typeof candidates)[number]): number => {
      if (entry.platform === 3 && entry.encoding === 10) return 4;
      if (entry.platform === 0) return 3;
      if (entry.platform === 3 && entry.encoding === 1) return 2;
      if (entry.platform === 3 && entry.encoding === 0) return 1;
      return 0;
    };
    return rank(b) - rank(a);
  });
  for (const candidate of ordered) {
    const format = reader.u16(candidate.offset);
    if (format === 12) {
      const parsed = readFormat12(reader, candidate.offset);
      if (parsed) return parsed;
    }
  }
  for (const candidate of ordered) {
    const format = reader.u16(candidate.offset);
    if (format === 4) {
      const parsed = readFormat4(reader, candidate.offset);
      if (parsed) return parsed;
    }
  }
  return undefined;
}
