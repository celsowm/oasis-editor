/**
 * Deterministic citation and bibliography formatting for document bibliography
 * sources (`b:Sources`). Word applies external XSL styles; this module
 * implements a bounded, fail-closed subset of common built-in styles for
 * qualified `CITATION` and `BIBLIOGRAPHY` fields. Unknown styles, locales,
 * switches or missing source tags preserve the cached field result.
 */
import type {
  EditorBibliographySource,
  EditorBibliographySources,
} from "@/core/model.js";
import {
  parseFieldInstruction,
  type FieldInstructionToken,
} from "@/ooxml/word/fieldInstruction.js";
import { parseFieldFormatSwitches } from "@/ooxml/word/fieldFormatSwitches.js";

export type BibliographyStyle =
  "apa" | "mla" | "chicago" | "ieee" | "harvard" | "vancouver";

export interface CitationField {
  type: "CITATION";
  tag: string;
  additionalTags: readonly string[];
  locale?: string;
  prefix?: string;
  suffix?: string;
  page?: string;
  volume?: string;
  suppressAuthor?: true;
  suppressYear?: true;
  suppressTitle?: true;
}

export interface BibliographyFieldSettings {
  locale?: string;
  tag?: string;
}

const LANGUAGE_IDS: Readonly<Record<string, string>> = {
  "1033": "en-US",
  "2057": "en-GB",
  "1046": "pt-BR",
  "2070": "pt-PT",
  "1034": "es-ES",
  "1036": "fr-FR",
  "1031": "de-DE",
};

/** Map a supported BCP-47 locale to its Word field LCID. */
export function citationLocaleId(locale: string): string | undefined {
  const canonical = locale.trim();
  for (const [id, tag] of Object.entries(LANGUAGE_IDS)) {
    if (tag.toLowerCase() === canonical.toLowerCase()) return id;
  }
  return undefined;
}

const MAX_TAG_LENGTH = 256;
const MAX_TEXT_LENGTH = 512;
const MAX_NUMBER_LENGTH = 64;

function controlFree(value: string): boolean {
  return ![...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

function textArgument(
  token: FieldInstructionToken | undefined,
  max = MAX_TEXT_LENGTH,
  allowEmpty = false,
): string | undefined {
  if (!token || token.kind === "switch") return undefined;
  if ((!allowEmpty && token.value.length === 0) || token.value.length > max)
    return undefined;
  return controlFree(token.value) ? token.value : undefined;
}

function tagArgument(
  token: FieldInstructionToken | undefined,
): string | undefined {
  if (!token || token.kind === "switch") return undefined;
  const value = token.value;
  if (
    !value ||
    value.length > MAX_TAG_LENGTH ||
    value !== value.trim() ||
    !controlFree(value)
  )
    return undefined;
  return value;
}

function numberArgument(
  token: FieldInstructionToken | undefined,
): string | undefined {
  if (!token || token.kind === "switch") return undefined;
  if (
    !token.value ||
    token.value.length > MAX_NUMBER_LENGTH ||
    !controlFree(token.value)
  )
    return undefined;
  return token.value;
}

function localeArgument(
  token: FieldInstructionToken | undefined,
): string | undefined {
  if (!token || token.kind === "switch") return undefined;
  const mapped = LANGUAGE_IDS[token.value] ?? token.value;
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/.test(mapped)) return undefined;
  try {
    const locale = Intl.getCanonicalLocales(mapped)[0];
    return locale && Intl.Collator.supportedLocalesOf([locale]).length
      ? locale
      : undefined;
  } catch {
    return undefined;
  }
}

function instructionTokens(
  raw: string,
  command: string,
): readonly FieldInstructionToken[] | undefined {
  const parsed = parseFieldInstruction(raw);
  if (parsed.error || parsed.command !== command) return undefined;
  const format = parseFieldFormatSwitches(parsed.tokens.slice(1), command);
  return format?.remaining;
}

/** Parse CITATION's command-specific arguments after general formatting
 * switches have been removed by the caller. */
export function parseCitationTokens(
  tokens: readonly FieldInstructionToken[],
): CitationField | undefined {
  const head = tokens[0];
  if (!head || head.kind === "switch") return undefined;
  const tag = tagArgument(head);
  if (!tag) return undefined;
  const field: CitationField = {
    type: "CITATION",
    tag,
    additionalTags: [],
  };
  const additionalTags: string[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "switch") return undefined;
    const name = token.value.toLowerCase();
    if (name !== "m") {
      if (seen.has(name)) return undefined;
      seen.add(name);
    }
    if (name === "l") {
      const locale = localeArgument(tokens[++index]);
      if (!locale) return undefined;
      field.locale = locale;
    } else if (name === "f") {
      const prefix = textArgument(tokens[++index], MAX_TEXT_LENGTH, true);
      if (prefix === undefined) return undefined;
      field.prefix = prefix;
    } else if (name === "s") {
      const suffix = textArgument(tokens[++index], MAX_TEXT_LENGTH, true);
      if (suffix === undefined) return undefined;
      field.suffix = suffix;
    } else if (name === "p" || name === "v") {
      const value = numberArgument(tokens[++index]);
      if (value === undefined) return undefined;
      if (name === "p") field.page = value;
      else field.volume = value;
    } else if (name === "n" || name === "y" || name === "t") {
      if (name === "n") field.suppressAuthor = true;
      else if (name === "y") field.suppressYear = true;
      else field.suppressTitle = true;
    } else if (name === "m") {
      const extra = tagArgument(tokens[++index]);
      if (!extra) return undefined;
      additionalTags.push(extra);
    } else return undefined;
  }
  if (additionalTags.length > 0) field.additionalTags = additionalTags;
  return field;
}

export function parseCitationInstruction(
  raw: string,
): CitationField | undefined {
  const tokens = instructionTokens(raw, "CITATION");
  return tokens ? parseCitationTokens(tokens) : undefined;
}

/** Parse BIBLIOGRAPHY's `\l` and `\m` subset. `\f` locale filtering is not
 * modeled on sources, so it fails closed with other unsupported switches. */
export function parseBibliographyTokens(
  tokens: readonly FieldInstructionToken[],
): BibliographyFieldSettings | undefined {
  const settings: BibliographyFieldSettings = {};
  const seen = new Set<string>();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "switch") return undefined;
    const name = token.value.toLowerCase();
    if (seen.has(name)) return undefined;
    seen.add(name);
    if (name === "l") {
      const locale = localeArgument(tokens[++index]);
      if (!locale) return undefined;
      settings.locale = locale;
    } else if (name === "m") {
      const tag = tagArgument(tokens[++index]);
      if (!tag) return undefined;
      settings.tag = tag;
    } else return undefined;
  }
  return settings;
}

export function parseBibliographyInstruction(
  raw: string,
): BibliographyFieldSettings | undefined {
  const tokens = instructionTokens(raw, "BIBLIOGRAPHY");
  return tokens ? parseBibliographyTokens(tokens) : undefined;
}

export function normalizeBibliographyStyle(
  style: string | undefined,
): BibliographyStyle | undefined {
  if (!style || !style.trim()) return "apa";
  const normalized = style
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (normalized === "apa") return "apa";
  if (normalized === "mla") return "mla";
  if (normalized === "chicago" || normalized === "chicagoad") return "chicago";
  if (normalized === "ieee") return "ieee";
  if (normalized === "harvard") return "harvard";
  if (normalized === "vancouver") return "vancouver";
  return undefined;
}

export function resolveBibliographySource(
  sources: EditorBibliographySources,
  tag: string,
): EditorBibliographySource | undefined {
  for (const id of sources.order) {
    const source = sources.items[id];
    if (!source) continue;
    if (source.id === tag || source.docxTagHint === tag) return source;
  }
  return undefined;
}

interface Person {
  last: string;
  first: string;
  middle: string;
}

function parsePerson(raw: string): Person {
  const value = raw.trim();
  const comma = value.indexOf(",");
  if (comma >= 0) {
    const last = value.slice(0, comma).trim();
    const rest = value
      .slice(comma + 1)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return { last, first: rest[0] ?? "", middle: rest.slice(1).join(" ") };
  }
  const parts = value.split(/\s+/).filter(Boolean);
  if (parts.length <= 1)
    return { last: parts[0] ?? value, first: "", middle: "" };
  return {
    last: parts.at(-1)!,
    first: parts[0]!,
    middle: parts.slice(1, -1).join(" "),
  };
}

function parsePersons(raw: string | undefined): Person[] {
  if (!raw?.trim()) return [];
  return raw
    .split(";")
    .map((entry) => parsePerson(entry))
    .filter((person) => person.last.length > 0);
}

function initials(name: string, periods: boolean): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((segment) => `${segment[0]!.toUpperCase()}${periods ? "." : ""}`)
        .join("-"),
    )
    .join(" ");
}

function compactInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((segment) => segment[0]!.toUpperCase())
        .join("-"),
    )
    .join("");
}

function directName(person: Person): string {
  return [person.first, person.middle, person.last]
    .filter(Boolean)
    .join(" ")
    .trim();
}

function invertedName(person: Person): string {
  const given = [person.first, person.middle].filter(Boolean).join(" ");
  return given ? `${person.last}, ${given}` : person.last;
}

function conjunction(locale: string, ampersand: boolean): string {
  const language = locale.split("-")[0]?.toLowerCase();
  if (language === "pt") return "e";
  if (language === "es") return "y";
  if (language === "fr") return "et";
  if (language === "de") return "und";
  return ampersand ? "&" : "and";
}

function sourcePersons(source: EditorBibliographySource): Person[] {
  const authors = parsePersons(source.author);
  if (authors.length > 0) return authors;
  return parsePersons(source.editor);
}

function citationAuthor(
  source: EditorBibliographySource,
  style: BibliographyStyle,
  locale: string,
): string | undefined {
  const corporate = source.corporate?.trim();
  if (corporate) return corporate;
  const persons = sourcePersons(source);
  if (persons.length === 0) return undefined;
  if (persons.length === 1) return persons[0]!.last;
  if (persons.length === 2) {
    const joiner =
      style === "apa" ? conjunction(locale, true) : conjunction(locale, false);
    return `${persons[0]!.last} ${joiner} ${persons[1]!.last}`;
  }
  return `${persons[0]!.last} et al.`;
}

function apaAuthors(
  source: EditorBibliographySource,
  style: "apa" | "harvard",
  locale: string,
): string | undefined {
  const corporate = source.corporate?.trim();
  if (corporate) return corporate;
  const persons = sourcePersons(source);
  if (persons.length === 0) return undefined;
  const formatted = persons.map((person) => {
    const given = [person.first, person.middle]
      .filter(Boolean)
      .map((name) => initials(name, true))
      .join(" ");
    return given ? `${person.last}, ${given}` : person.last;
  });
  const joiner = conjunction(locale, style === "apa");
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) {
    return style === "apa"
      ? `${formatted[0]}, ${joiner} ${formatted[1]}`
      : `${formatted[0]} ${joiner} ${formatted[1]}`;
  }
  return `${formatted.slice(0, -1).join(", ")}, ${joiner} ${formatted.at(-1)}`;
}

function mlaChicagoAuthors(
  source: EditorBibliographySource,
  locale: string,
): string | undefined {
  const corporate = source.corporate?.trim();
  if (corporate) return corporate;
  const persons = sourcePersons(source);
  if (persons.length === 0) return undefined;
  if (persons.length === 1) return invertedName(persons[0]!);
  if (persons.length === 2) {
    return `${invertedName(persons[0]!)}, ${conjunction(locale, false)} ${directName(persons[1]!)}`;
  }
  return `${invertedName(persons[0]!)}, ${persons
    .slice(1, -1)
    .map(directName)
    .join(", ")}, ${conjunction(locale, false)} ${directName(persons.at(-1)!)}`;
}

function ieeeAuthors(source: EditorBibliographySource): string | undefined {
  const corporate = source.corporate?.trim();
  if (corporate) return corporate;
  const persons = sourcePersons(source);
  if (persons.length === 0) return undefined;
  const formatted = persons.map((person) => {
    const given = initials(
      [person.first, person.middle].filter(Boolean).join(" "),
      true,
    );
    return given ? `${given} ${person.last}` : person.last;
  });
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`;
  return `${formatted.slice(0, -1).join(", ")}, and ${formatted.at(-1)}`;
}

function vancouverAuthors(
  source: EditorBibliographySource,
): string | undefined {
  const corporate = source.corporate?.trim();
  if (corporate) return corporate;
  const persons = sourcePersons(source);
  if (persons.length === 0) return undefined;
  return persons
    .map((person) => {
      const given = compactInitials(
        [person.first, person.middle].filter(Boolean).join(" "),
      );
      return given ? `${person.last} ${given}` : person.last;
    })
    .join(", ");
}

function ensurePeriod(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function apaDate(source: EditorBibliographySource): string {
  const year = source.year?.trim() || "n.d.";
  if (!source.month?.trim()) return year;
  const day = source.day?.trim();
  return day
    ? `${year}, ${source.month.trim()} ${day}`
    : `${year}, ${source.month.trim()}`;
}

function apaEntry(source: EditorBibliographySource, locale: string): string {
  const authors = apaAuthors(source, "apa", locale);
  const authorPart = authors ? ensurePeriod(authors) : "";
  const datePart = `(${apaDate(source)}).`;
  const title = ensurePeriod(source.title ?? "");
  if (source.kind === "article" || source.kind === "periodical") {
    const journal = source.journal?.trim();
    let sourcePart = journal ? ensurePeriod(journal) : "";
    const volume = source.volume?.trim();
    const issue = source.issue?.trim();
    if (volume) sourcePart += `, ${volume}${issue ? `(${issue})` : ""}`;
    else if (issue) sourcePart += `, (${issue})`;
    if (source.pages?.trim()) sourcePart += `, ${source.pages.trim()}`;
    sourcePart = sourcePart ? ensurePeriod(sourcePart) : "";
    return [
      authorPart,
      datePart,
      title,
      sourcePart,
      source.url?.trim(),
      source.doi ? `https://doi.org/${source.doi.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const publisherParts = [source.city?.trim(), source.publisher?.trim()].filter(
    Boolean,
  );
  const publisher = publisherParts.length
    ? ensurePeriod(publisherParts.join(": "))
    : "";
  const edition = source.edition?.trim()
    ? ensurePeriod(`${source.edition.trim()} ed`)
    : "";
  const url = source.url?.trim();
  const doi = source.doi?.trim();
  return [
    authorPart,
    datePart,
    edition,
    title,
    publisher,
    url,
    doi ? `https://doi.org/${doi}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function mlaTitle(source: EditorBibliographySource): string {
  const title = source.title?.trim() ?? "";
  if (source.kind === "article" || source.kind === "periodical") {
    return title ? `"${title}."` : "";
  }
  return ensurePeriod(title);
}

function mlaEntry(source: EditorBibliographySource, locale: string): string {
  const authors = mlaChicagoAuthors(source, locale);
  const authorPart = authors ? ensurePeriod(authors) : "";
  const title = mlaTitle(source);
  if (source.kind === "article" || source.kind === "periodical") {
    const journal = source.journal?.trim();
    const container: string[] = [];
    if (journal) container.push(journal);
    if (source.volume?.trim()) container.push(`vol. ${source.volume.trim()}`);
    if (source.issue?.trim()) container.push(`no. ${source.issue.trim()}`);
    if (source.year?.trim()) container.push(source.year.trim());
    if (source.pages?.trim()) container.push(`pp. ${source.pages.trim()}`);
    const containerText = container.length
      ? ensurePeriod(container.join(", "))
      : "";
    return [
      authorPart,
      title,
      containerText,
      source.url?.trim(),
      source.doi?.trim() ? `doi:${source.doi.trim()}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const edition = source.edition?.trim() ? `${source.edition.trim()} ed.,` : "";
  const publisherParts = [source.city?.trim(), source.publisher?.trim()].filter(
    Boolean,
  );
  const publisher = publisherParts.length
    ? `${publisherParts.join(": ")},`
    : "";
  const year = source.year?.trim() ? `${source.year.trim()}.` : "";
  const accessed = source.accessed?.trim()
    ? `Accessed ${source.accessed.trim()}.`
    : "";
  return [
    authorPart,
    title,
    edition,
    publisher,
    year,
    source.url?.trim(),
    accessed,
    source.doi?.trim() ? `doi:${source.doi.trim()}.` : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
}

function harvardEntry(
  source: EditorBibliographySource,
  locale: string,
): string {
  const authors = apaAuthors(source, "harvard", locale);
  const authorPart = authors ? ensurePeriod(authors) : "";
  const date = `(${source.year?.trim() || "n.d."}).`;
  const title = ensurePeriod(source.title ?? "");
  if (source.kind === "article" || source.kind === "periodical") {
    const journal = source.journal?.trim();
    let sourcePart = journal ? ensurePeriod(journal) : "";
    if (source.volume?.trim()) {
      sourcePart += `, ${source.volume.trim()}`;
      if (source.issue?.trim()) sourcePart += `(${source.issue.trim()})`;
    }
    if (source.pages?.trim()) sourcePart += `, pp. ${source.pages.trim()}`;
    sourcePart = sourcePart ? ensurePeriod(sourcePart) : "";
    return [
      authorPart,
      date,
      title,
      sourcePart,
      source.url?.trim(),
      source.doi?.trim() ? `doi:${source.doi.trim()}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const publisherParts = [source.city?.trim(), source.publisher?.trim()].filter(
    Boolean,
  );
  const publisher = publisherParts.length
    ? ensurePeriod(publisherParts.join(": "))
    : "";
  return [
    authorPart,
    date,
    title,
    publisher,
    source.url?.trim(),
    source.doi?.trim() ? `doi:${source.doi.trim()}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function ieeeEntry(source: EditorBibliographySource, index: number): string {
  const authors = ieeeAuthors(source);
  const title = source.title?.trim() ?? "";
  const year = source.year?.trim();
  const prefix = `[${index}]`;
  if (source.kind === "article" || source.kind === "periodical") {
    const journal = source.journal?.trim();
    const parts: string[] = [];
    if (journal) parts.push(`"${title},"`);
    else if (title) parts.push(`"${title}."`);
    if (journal) parts.push(journal);
    if (source.volume?.trim()) parts.push(`vol. ${source.volume.trim()}`);
    if (source.issue?.trim()) parts.push(`no. ${source.issue.trim()}`);
    if (source.pages?.trim()) parts.push(`pp. ${source.pages.trim()}`);
    if (year) parts.push(year);
    const body = [authors ? `${authors},` : "", ...parts]
      .filter(Boolean)
      .join(" ");
    return `${prefix} ${ensurePeriod(body)}`.trim();
  }
  const publisherParts = [source.city?.trim(), source.publisher?.trim()].filter(
    Boolean,
  );
  const body: string[] = [];
  if (authors) body.push(`${authors},`);
  if (title) {
    body.push(source.kind === "website" ? `"${title},"` : ensurePeriod(title));
  }
  if (publisherParts.length)
    body.push(`${publisherParts.join(": ")}${year ? "," : "."}`);
  if (year) body.push(`${year}.`);
  if (source.url?.trim())
    body.push(`[Online]. Available: ${source.url.trim()}.`);
  if (source.accessed?.trim())
    body.push(`Accessed: ${source.accessed.trim()}.`);
  if (source.doi?.trim()) body.push(`doi: ${source.doi.trim()}.`);
  return `${prefix} ${body.join(" ").replace(/\s+/g, " ").trim()}`.trim();
}

function vancouverEntry(
  source: EditorBibliographySource,
  index: number,
): string {
  const authors = vancouverAuthors(source);
  const prefix = `${index}.`;
  const segments: string[] = [];
  if (authors) segments.push(ensurePeriod(authors));
  const title = source.title?.trim();
  if (source.kind === "article" || source.kind === "periodical") {
    if (title) segments.push(ensurePeriod(title));
    const journal = source.journal?.trim();
    let tail = journal ? ensurePeriod(journal) : "";
    const year = source.year?.trim();
    const volume = source.volume?.trim();
    const issue = source.issue?.trim();
    const pages = source.pages?.trim();
    if (year || volume || issue || pages) {
      let citation = year ?? "";
      if (volume) citation += `${citation ? ";" : ""}${volume}`;
      if (issue) citation += `(${issue})`;
      if (pages) citation += `:${pages}`;
      tail = `${tail} ${ensurePeriod(citation)}`.trim();
    }
    if (tail) segments.push(tail);
  } else {
    if (title) segments.push(ensurePeriod(title));
    const publisherParts = [
      source.city?.trim(),
      source.publisher?.trim(),
    ].filter(Boolean);
    if (publisherParts.length || source.year?.trim()) {
      const place = publisherParts.join(": ");
      segments.push(
        `${place}${source.year?.trim() ? `; ${source.year.trim()}.` : "."}`,
      );
    }
  }
  if (source.url?.trim()) segments.push(`${ensurePeriod(source.url.trim())}`);
  if (source.doi?.trim()) segments.push(`doi: ${source.doi.trim()}.`);
  const body = segments.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return body ? `${prefix} ${body}` : prefix;
}

export function formatBibliographyEntry(
  source: EditorBibliographySource,
  style: BibliographyStyle,
  locale: string,
  index: number,
): string {
  switch (style) {
    case "apa":
      return apaEntry(source, locale);
    case "mla":
      return mlaEntry(source, locale);
    case "chicago":
      return mlaEntry(source, locale);
    case "harvard":
      return harvardEntry(source, locale);
    case "ieee":
      return ieeeEntry(source, index);
    case "vancouver":
      return vancouverEntry(source, index);
  }
}

function formatCitationSource(
  source: EditorBibliographySource,
  style: BibliographyStyle,
  locale: string,
  field: CitationField,
  primary: boolean,
): string | undefined {
  const resolvedAuthor = citationAuthor(source, style, locale);
  const author = field.suppressAuthor ? undefined : resolvedAuthor;
  const year = field.suppressYear
    ? undefined
    : source.year?.trim() || (style === "mla" ? undefined : "n.d.");
  const title = field.suppressTitle ? undefined : source.title?.trim();
  // A suppressed author is omitted rather than replaced by the title; the
  // title only substitutes when the source has no author at all.
  const fallbackTitle = resolvedAuthor ? undefined : title;
  if (style === "mla") {
    const labels: string[] = [];
    if (author) labels.push(author);
    else if (fallbackTitle) labels.push(fallbackTitle);
    if (labels.length === 0) return undefined;
    let body = labels.join(" ");
    if (primary && field.volume && field.page)
      body += ` ${field.volume}:${field.page}`;
    else if (primary && field.page) body += ` ${field.page}`;
    else if (primary && field.volume) body += ` ${field.volume}`;
    return body;
  }
  const chunks: string[] = [];
  if (author) chunks.push(author);
  else if (fallbackTitle) chunks.push(fallbackTitle);
  if (year) chunks.push(year);
  if (chunks.length === 0) {
    if (fallbackTitle) chunks.push(fallbackTitle);
    else return undefined;
  }
  let body = chunks.join(style === "chicago" ? " " : ", ");
  if (primary) {
    if (style === "apa") {
      if (field.volume && field.page) body += `, ${field.volume}:${field.page}`;
      else if (field.page) body += `, p. ${field.page}`;
      else if (field.volume) body += `, ${field.volume}`;
    } else if (style === "chicago") {
      if (field.page) body += `, ${field.page}`;
      else if (field.volume) body += `, ${field.volume}`;
    } else if (field.page) {
      body += `, p. ${field.page}`;
    }
  }
  return body;
}

/** Resolve one CITATION field against the source registry. */
export function formatCitationField(
  sources: EditorBibliographySources,
  field: CitationField,
  citationOrder?: ReadonlyMap<string, number>,
): string | undefined {
  const style = normalizeBibliographyStyle(sources.style);
  if (!style) return undefined;
  const locale = field.locale ?? "en-US";
  const tags = [field.tag, ...field.additionalTags];
  const resolved: EditorBibliographySource[] = [];
  for (const tag of tags) {
    const source = resolveBibliographySource(sources, tag);
    if (!source) return undefined;
    resolved.push(source);
  }
  if (resolved.length === 0) return undefined;
  const prefix = field.prefix ?? "";
  const suffix = field.suffix ?? "";
  if (style === "ieee" || style === "vancouver") {
    const numbers: number[] = [];
    for (const tag of tags) {
      const explicit = citationOrder?.get(tag);
      const source = resolveBibliographySource(sources, tag);
      const fallback = source
        ? sources.order.indexOf(source.id) + 1
        : undefined;
      const value = explicit ?? fallback;
      if (!value || value < 1) return undefined;
      if (!numbers.includes(value)) numbers.push(value);
    }
    numbers.sort((a, b) => a - b);
    const page = field.page
      ? `, ${style === "ieee" ? "p. " : "p. "}${field.page}`
      : "";
    const core = numbers.join(", ") + page;
    if (style === "ieee") return `${prefix}[${core}]${suffix}`;
    return `${prefix}(${core})${suffix}`;
  }
  const parts: string[] = [];
  for (const [index, source] of resolved.entries()) {
    const part = formatCitationSource(
      source,
      style,
      locale,
      index === 0 ? field : { ...field, page: undefined, volume: undefined },
      index === 0,
    );
    if (!part) return undefined;
    parts.push(part);
  }
  return `(${prefix}${parts.join("; ")}${suffix})`;
}

export interface FormattedBibliographyEntry {
  id: string;
  tag: string;
  text: string;
}

export interface FormatBibliographyOptions {
  locale?: string;
  tag?: string;
  /** Citation tags in document appearance order. When non-empty only cited
   * sources are listed, matching Word's current-document bibliography. */
  citedTags?: readonly string[];
}

export interface FormattedBibliography {
  style: BibliographyStyle;
  locale: string;
  entries: FormattedBibliographyEntry[];
}

/** Format BIBLIOGRAPHY entries deterministically for a source registry. */
export function formatBibliography(
  sources: EditorBibliographySources,
  options: FormatBibliographyOptions = {},
): FormattedBibliography | undefined {
  const style = normalizeBibliographyStyle(sources.style);
  if (!style) return undefined;
  const locale = options.locale ?? "en-US";
  let selected: EditorBibliographySource[];
  if (options.tag) {
    const source = resolveBibliographySource(sources, options.tag);
    if (!source) return undefined;
    selected = [source];
  } else if (options.citedTags && options.citedTags.length > 0) {
    const seen = new Set<string>();
    selected = [];
    for (const tag of options.citedTags) {
      const source = resolveBibliographySource(sources, tag);
      if (!source) return undefined;
      if (seen.has(source.id)) continue;
      seen.add(source.id);
      selected.push(source);
    }
  } else {
    selected = sources.order
      .map((id) => sources.items[id])
      .filter((source): source is EditorBibliographySource => Boolean(source));
  }
  const numeric = style === "ieee" || style === "vancouver";
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  if (!numeric) {
    const sortKey = (source: EditorBibliographySource): string => {
      const author =
        source.corporate?.trim() ||
        sourcePersons(source)[0]?.last ||
        source.title?.trim() ||
        "";
      return `${author}|${source.year?.trim() ?? ""}|${source.title?.trim() ?? ""}`;
    };
    selected = [...selected].sort((a, b) =>
      collator.compare(sortKey(a), sortKey(b)),
    );
  }
  const entries = selected.map((source, index): FormattedBibliographyEntry => ({
    id: source.id,
    tag: source.docxTagHint ?? source.id,
    text: formatBibliographyEntry(source, style, locale, index + 1),
  }));
  return { style, locale, entries };
}
