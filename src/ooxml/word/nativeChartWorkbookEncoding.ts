const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_DECODE: Int16Array = ((): Int16Array => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function decodeBase64Bytes(value: string): Uint8Array | undefined {
  if (value.length === 0 || value.length % 4 !== 0) return undefined;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (padding > 0 && value.length < 4) return undefined;
  const output = new Uint8Array((value.length / 4) * 3 - padding);
  let out = 0;
  for (let i = 0; i < value.length; i += 4) {
    const a = BASE64_DECODE[value.charCodeAt(i)]!;
    const b = BASE64_DECODE[value.charCodeAt(i + 1)]!;
    const cChar = value[i + 2]!;
    const dChar = value[i + 3]!;
    const c = cChar === "=" ? 0 : BASE64_DECODE[cChar.charCodeAt(0)]!;
    const d = dChar === "=" ? 0 : BASE64_DECODE[dChar.charCodeAt(0)]!;
    if (a < 0 || b < 0 || c < 0 || d < 0) return undefined;
    if (cChar === "=" && dChar !== "=") return undefined;
    if (cChar === "=" && i + 4 !== value.length) return undefined;
    if (dChar === "=" && i + 4 !== value.length) return undefined;
    output[out++] = (a << 2) | (b >> 4);
    if (cChar !== "=") output[out++] = ((b & 0x0f) << 4) | (c >> 2);
    if (dChar !== "=") output[out++] = ((c & 0x03) << 6) | d;
  }
  return output;
}

export function encodeBase64Bytes(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const chunkSize = 0x3000;
  for (let start = 0; start < bytes.length; start += chunkSize) {
    const end = Math.min(bytes.length, start + chunkSize);
    let chunk = "";
    for (let i = start; i < end; i += 3) {
      const a = bytes[i]!;
      const b = i + 1 < end ? bytes[i + 1]! : 0;
      const c = i + 2 < end ? bytes[i + 2]! : 0;
      const triple = (a << 16) | (b << 8) | c;
      chunk += BASE64_ALPHABET[(triple >> 18) & 63];
      chunk += BASE64_ALPHABET[(triple >> 12) & 63];
      chunk += i + 1 < end ? BASE64_ALPHABET[(triple >> 6) & 63] : "=";
      chunk += i + 2 < end ? BASE64_ALPHABET[triple & 63] : "=";
    }
    chunks.push(chunk);
  }
  return chunks.join("");
}

export function pathKey(path: string): string | undefined {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.endsWith("/")) return undefined;
  const segments = normalized.split("/");
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..")
  ) {
    return undefined;
  }
  return segments.join("/");
}
