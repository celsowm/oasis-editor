import type { EditorSignatureLineRunData } from "@/core/model.js";
import { EMU_PER_PX, PT_PER_PX } from "@/core/units.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";

const DEFAULT_ALT = "Microsoft Office Signature Line...";
const DEFAULT_RELATIVE_HEIGHT = 251658752;

function formatPt(px: number, signed = false): string {
  const value = Number.isFinite(px) ? px : 0;
  const points = (signed ? value : Math.max(0, value)) * PT_PER_PX;
  return `${Math.round(points * 100) / 100}pt`;
}

function formatVmlBoolean(value: boolean | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value ? "t" : "f";
}

function mapVmlRelativeFrom(
  relativeFrom: string | undefined,
  axis: "horizontal" | "vertical",
): string | undefined {
  if (!relativeFrom) return undefined;
  if (axis === "horizontal") {
    if (relativeFrom === "column") return "text";
    if (relativeFrom === "character") return "char";
  } else {
    if (relativeFrom === "paragraph") return "text";
    if (relativeFrom === "column") return "text";
  }
  return relativeFrom;
}

function buildVmlStyle(data: EditorSignatureLineRunData): string {
  const parts: string[] = [];
  if (data.floating) {
    const floating = data.floating;
    parts.push("position:absolute");
    const left =
      floating.positionH?.offset !== undefined
        ? floating.positionH.offset / EMU_PER_PX
        : 0;
    const top =
      floating.positionV?.offset !== undefined
        ? floating.positionV.offset / EMU_PER_PX
        : 0;
    parts.push(`margin-left:${formatPt(left, true)}`);
    parts.push(`margin-top:${formatPt(top, true)}`);
    const relativeHeight = Math.max(
      1,
      Math.round(floating.relativeHeight ?? DEFAULT_RELATIVE_HEIGHT),
    );
    parts.push(
      `z-index:${floating.behindDoc ? -relativeHeight : relativeHeight}`,
    );
    if (floating.positionH?.relativeFrom) {
      parts.push(
        `mso-position-horizontal-relative:${mapVmlRelativeFrom(
          floating.positionH.relativeFrom,
          "horizontal",
        )}`,
      );
    }
    if (floating.positionH?.align) {
      parts.push(
        `mso-position-horizontal:${floating.positionH.align === "center" ? "center" : floating.positionH.align}`,
      );
    }
    if (floating.positionV?.relativeFrom) {
      parts.push(
        `mso-position-vertical-relative:${mapVmlRelativeFrom(
          floating.positionV.relativeFrom,
          "vertical",
        )}`,
      );
    }
    if (floating.positionV?.align) {
      parts.push(
        `mso-position-vertical:${floating.positionV.align === "center" ? "middle" : floating.positionV.align}`,
      );
    }
  }
  parts.push(`width:${formatPt(data.width)}`);
  parts.push(`height:${formatPt(data.height)}`);
  if (data.rotation !== undefined) {
    const normalized = ((data.rotation % 360) + 360) % 360;
    if (normalized) parts.push(`rotation:${Math.round(normalized)}`);
  }
  return parts.join(";");
}

function stableGuid(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0;
  }
  const hex = (value: number): string =>
    value.toString(16).padStart(8, "0").toUpperCase();
  const a = hex(h1);
  const b = hex(h2);
  const c = hex(Math.imul(h1 ^ h2, 0xc2b2ae35) >>> 0);
  const d = hex(Math.imul(h2 ^ (h1 >>> 7), 0x27d4eb2f) >>> 0);
  return `{${a}-${b.slice(0, 4)}-${b.slice(4)}-${c.slice(0, 4)}-${c.slice(4)}${d.slice(0, 4)}}`;
}

function buildSignatureLineAttributes(
  data: EditorSignatureLineRunData,
  runId: string,
): string {
  const attributes: string[] = [
    'v:ext="edit"',
    `id="${escapeXml(data.id ?? stableGuid(`${runId}|${data.providerId}|${data.suggestedSigner ?? ""}`))}"`,
    `provid="${escapeXml(data.providerId)}"`,
    'issignatureline="t"',
  ];
  const optional: Array<[string, string | undefined]> = [
    ["suggestedsigner", data.suggestedSigner],
    ["suggestedsigner2", data.suggestedSignerTitle],
    ["suggestedsigneremail", data.suggestedSignerEmail],
    ["signinginstructionsset", formatVmlBoolean(data.signingInstructionsSet)],
    ["signinginstructions", data.signingInstructions],
    ["allowcomments", formatVmlBoolean(data.allowComments)],
    ["showsigndate", formatVmlBoolean(data.showSignDate)],
    ["addlxml", data.additionalXml],
    ["sigprovurl", data.signatureProviderUrl],
  ];
  for (const [name, value] of optional) {
    if (value === undefined) continue;
    attributes.push(`o:${name}="${escapeXml(value)}"`);
  }
  return attributes.join(" ");
}

/**
 * Serialize a modeled signature line back to its VML `w:pict` representation:
 * `v:shape` with the preview `v:imagedata` relationship, lock and
 * `o:signatureline` metadata.
 */
export function serializeSignatureLineRun(
  runId: string,
  data: EditorSignatureLineRunData,
  rPrXml: string,
  previewRId: string | undefined,
): string {
  const style = buildVmlStyle(data);
  const alt = escapeXml(data.alt?.trim() || DEFAULT_ALT);
  const imageData = previewRId
    ? `<v:imagedata r:id="${escapeXml(previewRId)}" o:title=""/>`
    : "";
  return `<w:r>${rPrXml}<w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" type="#_x0000_t75" style="${style}" alt="${alt}" filled="f" stroked="f">${imageData}<o:lock v:ext="edit"/><o:signatureline ${buildSignatureLineAttributes(data, runId)}/></v:shape></w:pict></w:r>`;
}
