import type { Email } from "postal-mime";

interface HtmlArchive {
  html: string;
  images: Map<string, string>;
  base?: string;
}

function header(part: Email, key: string): string | undefined {
  return part.headers.find((entry) => entry.key === key)?.value;
}

export async function readMhtmlChunk(
  buffer: ArrayBuffer,
): Promise<HtmlArchive> {
  const { default: PostalMime } = await import("postal-mime");
  const images = new Map<string, string>();
  const bytes = new Uint8Array(buffer);
  // MIME headers are ASCII. A single-byte decoder preserves the offsets of
  // binary attachments when slicing the original data for the MIME decoder.
  const raw = new TextDecoder("windows-1252").decode(bytes);
  const headers = raw.split(/\r?\n\r?\n/, 1)[0]!.replace(/\r?\n[ \t]+/g, " ");
  const boundary = /\bboundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(headers);
  const marker = boundary ? "--" + (boundary[1] ?? boundary[2]) : undefined;
  const parts: Uint8Array[] = [];
  if (marker) {
    let start = -1;
    let offset = 0;
    for (const line of raw.split("\n")) {
      const delimiter = line.trimEnd();
      if (delimiter === marker || delimiter === marker + "--") {
        if (start >= 0) parts.push(bytes.subarray(start, offset));
        if (delimiter !== marker) {
          start = -1;
          break;
        }
        start = offset + line.length + 1;
      }
      offset += line.length + 1;
    }
    if (start >= 0) parts.push(bytes.subarray(start));
  }
  if (!parts.length) parts.push(bytes);
  let html = "";
  let base: string | undefined;
  for (const part of parts) {
    const email = await PostalMime.parse(part, {
      attachmentEncoding: "base64",
    });
    const location = header(email, "content-location");
    if (!html && email.html) {
      html = email.html;
      base = location;
    }
    for (const attachment of email.attachments) {
      if (
        !attachment.mimeType.startsWith("image/") ||
        typeof attachment.content !== "string"
      )
        continue;
      const url = `data:${attachment.mimeType};base64,${attachment.content}`;
      if (attachment.contentId)
        images.set("cid:" + attachment.contentId.replace(/^<|>$/g, ""), url);
      if (attachment.filename) images.set(attachment.filename, url);
      if (location) {
        images.set(location, url);
        if (base) {
          try {
            images.set(new URL(location, base).href, url);
          } catch {
            // Keep relative archive locations available verbatim.
          }
        }
      }
    }
  }
  return { html, images, base };
}
