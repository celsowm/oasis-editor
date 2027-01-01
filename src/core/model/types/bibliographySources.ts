/**
 * Bibliography source registry (Word's `b:Sources` data store).
 *
 * Each source is a citation source that can be referenced by `CITATION`
 * fields and emitted by a `BIBLIOGRAPHY` field. The registry is the
 * document-level equivalent of Word's source manager: sources are added,
 * edited and removed through commands, imported from `b:Sources` package
 * parts and written back through canonical and source-backed DOCX export.
 */
export interface EditorBibliographySource {
  /** Stable editor-local id (not the DOCX `b:Tag`). */
  id: string;
  /** Original DOCX `b:Tag`, used as a hint for export id stability. */
  docxTagHint?: string;
  /** Source type: book, bookSection, article, periodical, website, report,
   * conference, case, film, other … */
  kind:
    | "book"
    | "bookSection"
    | "article"
    | "periodical"
    | "website"
    | "report"
    | "conference"
    | "case"
    | "film"
    | "other";
  /** "Last, First; Last, First" (ignored when `corporate` is set). */
  author?: string;
  /** Corporate author, written whole and used in place of `author` when set. */
  corporate?: string;
  /** Source title. */
  title?: string;
  /** Publication year. */
  year?: string;
  /** Publication month. */
  month?: string;
  /** Publication day. */
  day?: string;
  /** Publication city. */
  city?: string;
  /** Publisher. */
  publisher?: string;
  /** Journal name (articles/periodicals). */
  journal?: string;
  /** Volume number. */
  volume?: string;
  /** Issue number. */
  issue?: string;
  /** Page range. */
  pages?: string;
  /** URL (websites/electronic sources). */
  url?: string;
  /** Editor. */
  editor?: string;
  /** Translator. */
  translator?: string;
  /** Edition. */
  edition?: string;
  /** Date accessed (websites). */
  accessed?: string;
  /** DOI (fallback for standard number). */
  doi?: string;
}

export interface EditorBibliographySources {
  items: Record<string, EditorBibliographySource>;
  /** Stable creation/import order for deterministic export. */
  order: string[];
  /** Citation style recorded on `b:Sources/@StyleName` (e.g. `MLA`, `APA`). */
  style?: string;
}
