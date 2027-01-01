/**
 * Export of Word's bibliography source store (`b:Sources`).
 *
 * Serializes the document-level `EditorBibliographySources` registry back to
 * the `b:Sources` custom XML package part (`customXml/item1.xml`) read by
 * Word's source manager.
 */
import type {
  EditorBibliographySource,
  EditorBibliographySources,
} from "@/core/model.js";
import { escapeXml } from "./xmlUtils.js";

const BIBLIOGRAPHY_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/bibliography";

const SOURCE_TYPE_BY_KIND: Readonly<
  Record<EditorBibliographySource["kind"], string>
> = {
  book: "Book",
  bookSection: "BookSection",
  article: "JournalArticle",
  periodical: "ArticleInAPeriodical",
  website: "InternetSite",
  report: "Report",
  conference: "ConferenceProceedings",
  case: "Case",
  film: "Film",
  other: "Misc",
};

function attr(xml: string): string {
  return ` ${xml}`;
}

function leaf(name: string, value: string | undefined): string {
  if (!value) return "";
  return `<${name}>${escapeXml(value)}</${name}>`;
}

function writeNameList(w: string[], names: string): void {
  w.push("<b:NameList>");
  for (const raw of names
    .split(";")
    .map((n) => n.trim())
    .filter((n) => n.length > 0)) {
    w.push("<b:Person>");
    const comma = raw.indexOf(",");
    if (comma >= 0) {
      const last = raw.slice(0, comma).trim();
      const firstMiddle = raw.slice(comma + 1).trim();
      w.push(`<b:Last>${escapeXml(last)}</b:Last>`);
      if (firstMiddle.length > 0) {
        const parts = firstMiddle.split(/\s+/).filter((p) => p.length > 0);
        if (parts.length > 0) {
          w.push(`<b:First>${escapeXml(parts[0]!)}</b:First>`);
        }
        if (parts.length > 1) {
          w.push(`<b:Middle>${escapeXml(parts.slice(1).join(" "))}</b:Middle>`);
        }
      }
    } else {
      w.push(`<b:Last>${escapeXml(raw)}</b:Last>`);
    }
    w.push("</b:Person>");
  }
  w.push("</b:NameList>");
}

function splitAccessedDate(accessed: string): {
  y?: string;
  m?: string;
  d?: string;
} {
  const trimmed = accessed.trim();
  if (trimmed.length === 0) return {};
  const parts = trimmed.includes("-")
    ? trimmed.split("-")
    : trimmed.includes("/")
      ? trimmed.split("/")
      : [];
  if (parts.length === 3) {
    return { y: parts[0]!.trim(), m: parts[1]!.trim(), d: parts[2]!.trim() };
  }
  if (parts.length === 2) {
    return { y: parts[0]!.trim(), m: parts[1]!.trim() };
  }
  if (parts.length === 1 && parts[0]!.trim().length > 0) {
    return { y: parts[0]!.trim() };
  }
  return {};
}

/** Serialize `b:Sources` from the bibliography source registry. */
export function buildBibliographySourcesXml(
  sources: EditorBibliographySources,
): string {
  const styleName = sources.style ?? "APA";
  const selected = styleName.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const parts: string[] = [];
  parts.push(
    `<b:Sources xmlns:b="${BIBLIOGRAPHY_NS}" xmlns="${BIBLIOGRAPHY_NS}"${attr(`SelectedStyle="\\${selected}.XSL"`)}${attr(`StyleName="${escapeXml(styleName)}"`)}>`,
  );
  for (const id of sources.order) {
    const source = sources.items[id];
    if (!source) continue;
    parts.push("<b:Source>");
    parts.push(leaf("b:Tag", source.id));
    parts.push(
      `<b:SourceType>${SOURCE_TYPE_BY_KIND[source.kind]}</b:SourceType>`,
    );
    const corporate = (source.corporate ?? "").trim();
    const hasContributors =
      (source.author ?? "").length > 0 ||
      corporate.length > 0 ||
      (source.editor ?? "").length > 0 ||
      (source.translator ?? "").length > 0;
    if (hasContributors) {
      parts.push("<b:Author>");
      if (corporate.length > 0) {
        parts.push("<b:Author><b:Corporate>");
        parts.push(escapeXml(corporate));
        parts.push("</b:Corporate></b:Author>");
      } else if ((source.author ?? "").length > 0) {
        parts.push("<b:Author>");
        writeNameList(parts, source.author!);
        parts.push("</b:Author>");
      }
      if ((source.editor ?? "").length > 0) {
        parts.push("<b:Editor>");
        writeNameList(parts, source.editor!);
        parts.push("</b:Editor>");
      }
      if ((source.translator ?? "").length > 0) {
        parts.push("<b:Translator>");
        writeNameList(parts, source.translator!);
        parts.push("</b:Translator>");
      }
      parts.push("</b:Author>");
    }
    parts.push(leaf("b:Title", source.title));
    parts.push(leaf("b:Year", source.year));
    parts.push(leaf("b:Month", source.month));
    parts.push(leaf("b:Day", source.day));
    parts.push(leaf("b:City", source.city));
    parts.push(leaf("b:Publisher", source.publisher));
    parts.push(leaf("b:JournalName", source.journal));
    parts.push(leaf("b:Edition", source.edition));
    parts.push(leaf("b:Volume", source.volume));
    parts.push(leaf("b:Issue", source.issue));
    parts.push(leaf("b:Pages", source.pages));
    parts.push(leaf("b:URL", source.url));
    if ((source.accessed ?? "").length > 0) {
      const { y, m, d } = splitAccessedDate(source.accessed!);
      if (y) parts.push(`<b:YearAccessed>${escapeXml(y)}</b:YearAccessed>`);
      if (m) parts.push(`<b:MonthAccessed>${escapeXml(m)}</b:MonthAccessed>`);
      if (d) parts.push(`<b:DayAccessed>${escapeXml(d)}</b:DayAccessed>`);
      parts.push(`<b:Accessed>${escapeXml(source.accessed!)}</b:Accessed>`);
    }
    if ((source.doi ?? "").length > 0) {
      parts.push(`<b:DOI>${escapeXml(source.doi!)}</b:DOI>`);
      parts.push(
        `<b:StandardNumber>${escapeXml(source.doi!)}</b:StandardNumber>`,
      );
    }
    parts.push("</b:Source>");
  }
  parts.push("</b:Sources>");
  return parts.join("");
}
