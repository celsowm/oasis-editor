import { DOMParser } from "@xmldom/xmldom";
import { PX_PER_POINT, TWIPS_PER_POINT } from "@/core/units.js";
import { WELL_KNOWN_NAMESPACES } from "../namespaceRegistry.js";

export interface ParagraphFrame {
  width: number;
  height: number;
  heightRule: string;
  x: number;
  y: number;
  xAlign: string;
  yAlign: string;
  horizontalAnchor: string;
  verticalAnchor: string;
  horizontalSpace: number;
  verticalSpace: number;
  wrap: string;
}

// Older editor documents already store framePrXml. Decode that single source
// of truth once per distinct frame, including frames inherited from styles.
const cache = new Map<string, ParagraphFrame | null>();

export function readParagraphFrame(xml: string): ParagraphFrame | null {
  if (xml.length > 16384 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) return null;
  const cached = cache.get(xml);
  if (cached !== undefined) return cached;
  let frame: ParagraphFrame | null = null;
  try {
    const root = new DOMParser().parseFromString(
      xml,
      "application/xml",
    ).documentElement;
    if (!root || root.localName !== "framePr") return null;
    const attr = (name: string): string =>
      root.getAttributeNS(WELL_KNOWN_NAMESPACES.w!, name) ??
      root.getAttribute("w:" + name) ??
      root.getAttribute(name) ??
      "";
    if (attr("dropCap") && attr("dropCap") !== "none") return null;
    const length = (name: string): number => {
      const raw = attr(name);
      if (!/^[+-]?\d+$/.test(raw)) return 0;
      return (
        (Math.max(-31680, Math.min(31680, Number(raw))) * PX_PER_POINT) /
        TWIPS_PER_POINT
      );
    };
    frame = {
      width: Math.max(0, length("w")),
      height: Math.abs(length("h")),
      heightRule: attr("hRule"),
      x: length("x"),
      y: length("y"),
      xAlign: attr("xAlign"),
      yAlign: attr("yAlign"),
      horizontalAnchor: attr("hAnchor") || "page",
      verticalAnchor: attr("vAnchor") || "page",
      horizontalSpace: Math.max(0, length("hSpace")),
      verticalSpace: Math.max(0, length("vSpace")),
      wrap: attr("wrap"),
    };
  } catch {
    // A damaged optional property must not prevent the paragraph from flowing.
  }
  if (cache.size >= 128) cache.clear();
  cache.set(xml, frame);
  return frame;
}
