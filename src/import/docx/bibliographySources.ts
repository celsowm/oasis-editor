/**
 * Import of Word's bibliography source store (`b:Sources`).
 *
 * Bibliography sources live in a `b:Sources` custom XML package part
 * (`customXml/item1.xml`) discovered through the main part's relationships.
 * This module parses that part into the document-level
 * `EditorBibliographySources` registry. Sources with no usable content are
 * skipped, and a repeated `b:Tag` keeps the first occurrence (matching
 * craft-docx / Word behavior).
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorBibliographySource,
  EditorBibliographySources,
} from "@/core/model.js";

const BIBLIOGRAPHY_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/bibliography";

const SOURCE_KINDS: Readonly<Record<string, EditorBibliographySource["kind"]>> =
  {
    book: "book",
    booksection: "bookSection",
    chapter: "bookSection",
    article: "article",
    journal: "article",
    journalarticle: "article",
    periodical: "periodical",
    articleinaperiodical: "periodical",
    website: "website",
    site: "website",
    internetsite: "website",
    documentfrominternetsite: "website",
    electronicsource: "other",
    report: "report",
    conference: "conference",
    proceedings: "conference",
    conferenceproceedings: "conference",
    case: "case",
    art: "other",
    film: "film",
    interview: "other",
    patent: "other",
    performance: "other",
    soundrecording: "other",
    standard: "other",
    thesis: "other",
    misc: "other",
    other: "other",
  };

function childText(
  element: XmlElement | null | undefined,
  localName: string,
): string {
  if (!element) return "";
  const match = Array.from(
    element.getElementsByTagNameNS(BIBLIOGRAPHY_NS, localName),
  )[0];
  if (!match) return "";
  return (match.textContent ?? "").trim();
}

function parsePersons(parent: XmlElement | null | undefined): string {
  if (!parent) return "";
  const nameLists = Array.from(
    parent.getElementsByTagNameNS(BIBLIOGRAPHY_NS, "NameList"),
  );
  let personEls: XmlElement[];
  if (nameLists.length > 0) {
    personEls = nameLists.flatMap((list) =>
      Array.from(list.getElementsByTagNameNS(BIBLIOGRAPHY_NS, "Person")),
    );
  } else {
    personEls = Array.from(
      parent.getElementsByTagNameNS(BIBLIOGRAPHY_NS, "Person"),
    );
  }
  const names = personEls.map((person) => {
    const last = childText(person, "Last");
    const first = childText(person, "First");
    const middle = childText(person, "Middle");
    if (first && middle) return `${last}, ${first} ${middle}`;
    if (first) return `${last}, ${first}`;
    return last;
  });
  return names.filter((name) => name.length > 0).join("; ");
}

function roleNames(
  source: XmlElement | null | undefined,
  role: string,
): string {
  if (!source) return "";
  const authors = Array.from(
    source.getElementsByTagNameNS(BIBLIOGRAPHY_NS, "Author"),
  );
  let roles = authors
    .flatMap((author) =>
      Array.from(author.getElementsByTagNameNS(BIBLIOGRAPHY_NS, role)),
    )
    .map(parsePersons)
    .filter((value) => value.length > 0);
  if (roles.length === 0) {
    const direct = source.getElementsByTagNameNS(BIBLIOGRAPHY_NS, role);
    if (direct.length > 0) {
      roles = [parsePersons(direct[0] as XmlElement)].filter(
        (value) => value.length > 0,
      );
    }
  }
  return roles.join("; ");
}

function parseSource(
  sourceEl: XmlElement,
): EditorBibliographySource | undefined {
  const tag = childText(sourceEl, "Tag");
  const rawKind = childText(sourceEl, "SourceType");
  const kind: EditorBibliographySource["kind"] =
    SOURCE_KINDS[rawKind.toLowerCase()] ?? "book";

  let author = "";
  let corporate = "";
  let editor = "";
  let translator = "";
  const authorEl = sourceEl.getElementsByTagNameNS(
    BIBLIOGRAPHY_NS,
    "Author",
  )[0] as XmlElement | undefined;
  if (authorEl) {
    const nestedAuthor = authorEl.getElementsByTagNameNS(
      BIBLIOGRAPHY_NS,
      "Author",
    )[0] as XmlElement | undefined;
    const authSource = nestedAuthor ?? authorEl;
    author = parsePersons(authSource) || childText(authorEl, "Corporate");
    corporate = childText(authorEl, "Corporate");
    editor = roleNames(authorEl, "Editor") || childText(sourceEl, "Editor");
    translator =
      roleNames(authorEl, "Translator") || childText(sourceEl, "Translator");
  }
  if (!author && !corporate) {
    author = childText(sourceEl, "Author");
  }

  const title = childText(sourceEl, "Title");
  const year = childText(sourceEl, "Year");
  const accessed =
    childText(sourceEl, "Accessed") ||
    ((): string => {
      const y = childText(sourceEl, "YearAccessed");
      const m = childText(sourceEl, "MonthAccessed");
      const d = childText(sourceEl, "DayAccessed");
      if (y && m && d) return `${y}-${m}-${d}`;
      if (y && m) return `${y}-${m}`;
      return y;
    })();
  const doi =
    childText(sourceEl, "DOI") || childText(sourceEl, "StandardNumber");

  // Keep sources with some content, once each (by tag, or title and first
  // contributor untagged). An entirely empty b:Source is dropped.
  if (!tag && !title && !author && !corporate && !editor && !translator) {
    return undefined;
  }

  return {
    id: tag,
    kind,
    ...(tag ? { docxTagHint: tag } : {}),
    ...(author ? { author } : {}),
    ...(corporate ? { corporate } : {}),
    ...(title ? { title } : {}),
    ...(year ? { year } : {}),
    ...(childText(sourceEl, "Month")
      ? { month: childText(sourceEl, "Month") }
      : {}),
    ...(childText(sourceEl, "Day") ? { day: childText(sourceEl, "Day") } : {}),
    ...(childText(sourceEl, "City")
      ? { city: childText(sourceEl, "City") }
      : {}),
    ...(childText(sourceEl, "Publisher")
      ? { publisher: childText(sourceEl, "Publisher") }
      : {}),
    ...(childText(sourceEl, "JournalName")
      ? { journal: childText(sourceEl, "JournalName") }
      : {}),
    ...(childText(sourceEl, "Edition")
      ? { edition: childText(sourceEl, "Edition") }
      : {}),
    ...(childText(sourceEl, "Volume")
      ? { volume: childText(sourceEl, "Volume") }
      : {}),
    ...(childText(sourceEl, "Issue")
      ? { issue: childText(sourceEl, "Issue") }
      : {}),
    ...(childText(sourceEl, "Pages")
      ? { pages: childText(sourceEl, "Pages") }
      : {}),
    ...(childText(sourceEl, "URL") ? { url: childText(sourceEl, "URL") } : {}),
    ...(editor ? { editor } : {}),
    ...(translator ? { translator } : {}),
    ...(accessed ? { accessed } : {}),
    ...(doi ? { doi } : {}),
  };
}

/** Parse a `b:Sources` document into a bibliography source registry. */
export function parseBibliographySources(
  sourcesXml: string | null,
): EditorBibliographySources | undefined {
  if (!sourcesXml) return undefined;
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(sourcesXml)) return undefined;
  let document: ReturnType<DOMParser["parseFromString"]>;
  try {
    document = new DOMParser({
      onError: (): never => {
        throw new Error("Malformed bibliography sources");
      },
    }).parseFromString(sourcesXml, "application/xml");
  } catch {
    return undefined;
  }
  const parserError = document.getElementsByTagName("parsererror");
  if (parserError.length > 0) return undefined;
  const root = document.documentElement;
  if (!root) return undefined;
  if (root.namespaceURI !== BIBLIOGRAPHY_NS || root.localName !== "Sources") {
    return undefined;
  }
  const style =
    root.getAttributeNS(BIBLIOGRAPHY_NS, "StyleName") ??
    root.getAttribute("StyleName") ??
    undefined;
  const items: Record<string, EditorBibliographySource> = {};
  const order: string[] = [];
  const seenTags = new Set<string>();
  const seenUntagged = new Set<string>();
  let nextUntagged = 0;
  for (const sourceEl of Array.from(
    root.getElementsByTagNameNS(BIBLIOGRAPHY_NS, "Source"),
  )) {
    const parsed = parseSource(sourceEl);
    if (!parsed) continue;
    const key = parsed.docxTagHint ?? `untagged-${nextUntagged++}`;
    if (parsed.docxTagHint) {
      if (seenTags.has(parsed.docxTagHint)) continue;
      seenTags.add(parsed.docxTagHint);
    } else {
      const who =
        parsed.corporate ||
        parsed.author ||
        parsed.editor ||
        parsed.translator ||
        "";
      const untaggedKey = `${parsed.title ?? ""}|${who}`;
      if (seenUntagged.has(untaggedKey)) continue;
      seenUntagged.add(untaggedKey);
    }
    // The registry key doubles as the source id so untagged sources keep a
    // stable, non-empty identifier that matches their registry key.
    items[key] = { ...parsed, id: key };
    order.push(key);
  }
  if (order.length === 0 && !style) return undefined;
  return { items, order, ...(style ? { style } : {}) };
}
