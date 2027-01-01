import type { EditorHorizontalRuleRunData } from "@/core/model.js";
import { PT_PER_PX } from "@/core/units.js";
import { normalizeDocxColor } from "@/export/docx/xmlUtils.js";

function formatPt(px: number): string {
  const points = Math.max(0, Number.isFinite(px) ? px : 0) * PT_PER_PX;
  return `${Math.round(points * 100) / 100}pt`;
}

/** Serialize a VML horizontal rule back to `w:pict` > `v:rect o:hr="t"`. */
export function serializeHorizontalRuleRun(
  rule: EditorHorizontalRuleRunData,
  rPrXml: string,
): string {
  const width = rule.widthPercent > 0 ? "0" : formatPt(rule.width);
  const height = formatPt(rule.height);
  const percent = Math.max(0, Math.round(rule.widthPercent * 10));
  const attributes = [
    'xmlns:v="urn:schemas-microsoft-com:vml"',
    'xmlns:o="urn:schemas-microsoft-com:office:office"',
    `style="width:${width};height:${height}"`,
    `o:hrpct="${percent}"`,
    `o:hralign="${rule.align}"`,
    'o:hr="t"',
  ];
  if (rule.standard) attributes.push('o:hrstd="t"');
  if (rule.noShade) attributes.push('o:hrnoshade="t"');
  if (rule.color) {
    attributes.push(`fillcolor="#${normalizeDocxColor(rule.color)}"`);
  } else {
    attributes.push('filled="f"');
  }
  if (rule.strokeColor) {
    attributes.push(`strokecolor="#${normalizeDocxColor(rule.strokeColor)}"`);
    attributes.push(
      `strokeweight="${Math.max(0, rule.strokeWidth ?? 0.75)}pt"`,
    );
  } else {
    attributes.push('stroked="f"');
  }
  const opacity =
    rule.opacity !== undefined && rule.opacity < 1
      ? Math.max(0, Math.min(1, rule.opacity)).toFixed(4)
      : undefined;
  const rect = opacity
    ? `<v:rect ${attributes.join(" ")}><v:fill opacity="${opacity}"/></v:rect>`
    : `<v:rect ${attributes.join(" ")}/>`;
  return `<w:r>${rPrXml}<w:pict>${rect}</w:pict></w:r>`;
}
