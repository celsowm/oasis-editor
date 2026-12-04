// Hand-written DOCX fixtures for the pagination oracle.
//
// Geometry: page 8000 x 10080 twips with 1440 twip margins gives a 360pt body.
// Every body line uses exact 20pt spacing, so exactly 18 lines fit a page and a
// page break depends on line COUNT, never on glyph widths. Each fixture is
// designed so the page count discriminates the behavior under test.
import JSZip from "jszip";

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const SPACING = '<w:spacing w:before="0" w:after="0" w:line="400" w:lineRule="exact"/>';

export const LINES_PER_PAGE = 18;

/** One paragraph; `lines` > 1 uses hard line breaks so the line count is exact. */
export function para(text, opts = {}) {
  const {
    lines = 1,
    keepNext,
    keepLines,
    pageBreakBefore,
    widowControl,
    spacing = SPACING,
    sect,
    inner,
  } = opts;
  const ppr = [
    keepNext ? "<w:keepNext/>" : "",
    keepLines ? "<w:keepLines/>" : "",
    pageBreakBefore ? "<w:pageBreakBefore/>" : "",
    widowControl === true ? "<w:widowControl/>" : "",
    widowControl === false ? '<w:widowControl w:val="0"/>' : "",
    spacing,
    sect ?? "",
  ].join("");
  const runs =
    inner ??
    `<w:r>${Array.from(
      { length: lines },
      (_, i) => `<w:t>${text}${lines > 1 ? `.${i + 1}` : ""}</w:t>`,
    ).join("<w:br/>")}</w:r>`;
  return `<w:p><w:pPr>${ppr}</w:pPr>${runs}</w:p>`;
}

/** `count` plain one-line paragraphs labelled `${label}1..count`. */
export function filler(count, label = "L") {
  return Array.from({ length: count }, (_, i) => para(`${label}${i + 1}`)).join("");
}

export function sectPr({ type, cols, grid, extra = "", margins } = {}) {
  const left = margins?.left ?? 1440;
  const right = margins?.right ?? 1440;
  return (
    "<w:sectPr>" +
    (type ? `<w:type w:val="${type}"/>` : "") +
    '<w:pgSz w:w="8000" w:h="10080"/>' +
    `<w:pgMar w:top="1440" w:right="${right}" w:bottom="1440" w:left="${left}" w:header="720" w:footer="720" w:gutter="0"/>` +
    extra +
    (cols ? `<w:cols w:num="${cols}" w:space="360"/>` : "") +
    (grid ? `<w:docGrid w:type="lines" w:linePitch="${grid}"/>` : "") +
    "</w:sectPr>"
  );
}

function doc(body, finalSect) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${finalSect}</w:body></w:document>`;
}

function table(rows, { header = false } = {}) {
  const row = (i) =>
    "<w:tr><w:trPr>" +
    (header && i === 0 ? "<w:tblHeader/>" : "") +
    '<w:trHeight w:val="400" w:hRule="exact"/></w:trPr>' +
    '<w:tc><w:tcPr><w:tcW w:w="5000" w:type="dxa"/></w:tcPr>' +
    para(`R${i + 1}`) +
    "</w:tc></w:tr>";
  return (
    '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/>' +
    '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/>' +
    '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>' +
    "</w:tblPr><w:tblGrid><w:gridCol w:w=\"5000\"/></w:tblGrid>" +
    Array.from({ length: rows }, (_, i) => row(i)).join("") +
    "</w:tbl>"
  );
}

const FOOTNOTES_RELS_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes";

function footnotes(bodyLines) {
  const text = Array.from({ length: bodyLines }, (_, i) => `<w:t>N${i + 1}</w:t>`).join(
    "<w:br/>",
  );
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ${NS}>` +
    '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>' +
    '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' +
    `<w:footnote w:id="1"><w:p><w:pPr>${SPACING}</w:pPr><w:r>${text}</w:r></w:p></w:footnote>` +
    "</w:footnotes>"
  );
}

const refPara = (text) =>
  para(text, {
    inner: `<w:r><w:t>${text}</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r>`,
  });

/**
 * name -> { description, documentXml, footnotesXml? }
 * `expect` is the page count a faithful Word-compatible engine should give,
 * derived from the geometry above (documented per fixture); the oracle records
 * what WordCraft actually produces separately.
 */
// Glyph-width fixtures: Times New Roman 12pt on the 256pt-wide body. The texts
// are tuned so one wrap more or less shows up in the page count.
const KERN_TEXT =
  "AVA Wo Ya To Va We LT AWAY Yo Te Ty Vo AVA Wo Ya To Va We LT AWAY Yo Te Ty Vo AVA Wo";
const SHRINK_TEXT = "lorem ipsum dolor sit amet consectetur adipiscing elit";
const COMPAT_15 =
  '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>';

function timesParagraphs(count, text, { kern, justify } = {}) {
  const rpr =
    '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>' +
    (kern === true ? '<w:kern w:val="2"/>' : kern === 0 ? '<w:kern w:val="0"/>' : "") +
    '<w:sz w:val="24"/></w:rPr>';
  return Array.from({ length: count }, () =>
    para("", {
      spacing: SPACING + (justify ? '<w:jc w:val="both"/>' : ""),
      inner: `<w:r>${rpr}<w:t>${text}</w:t></w:r>`,
    }),
  ).join("");
}

export const fixtures = {
  overflow_40_lines: {
    description: "40 exact-spaced lines at 18 per page",
    expect: 3,
    documentXml: doc(filler(40), sectPr()),
  },
  page_break_before_mid: {
    description: "pageBreakBefore on the third of five lines",
    expect: 2,
    documentXml: doc(
      filler(2) + para("PBB", { pageBreakBefore: true }) + filler(2, "T"),
      sectPr(),
    ),
  },
  page_break_before_at_page_top: {
    description:
      "pageBreakBefore on a paragraph that already starts a page adds no blank page",
    expect: 2,
    documentXml: doc(
      filler(18) + para("PBB", { pageBreakBefore: true }) + filler(1, "T"),
      sectPr(),
    ),
  },
  keep_next_pushes_chain: {
    description:
      "keepNext first of a pair at 17/18 lines: the pair moves to the next page",
    expect: 3,
    documentXml: doc(
      filler(17) +
        para("K1", { keepNext: true }) +
        para("K2") +
        filler(17, "T"),
      sectPr(),
    ),
  },
  keep_next_chain_taller_than_page: {
    description:
      "a keepNext chain taller than a page breaks as usual instead of moving whole",
    expect: 2,
    documentXml: doc(
      filler(5) +
        Array.from({ length: 19 }, (_, i) => para(`C${i + 1}`, { keepNext: true })).join("") +
        para("C20") +
        filler(5, "T"),
      sectPr(),
    ),
  },
  keep_lines_moves_paragraph: {
    description: "a 4-line keepLines paragraph with 2 lines left moves whole",
    expect: 3,
    documentXml: doc(
      filler(16) + para("KL", { lines: 4, keepLines: true }) + filler(16, "T"),
      sectPr(),
    ),
  },
  widow_control_on: {
    description: "widow/orphan control moves a 3-line paragraph with 1 line left",
    expect: 3,
    documentXml: doc(
      filler(17) + para("W", { lines: 3, widowControl: true }) + filler(16, "T"),
      sectPr(),
    ),
  },
  widow_control_off: {
    description: "same document with widow control off splits the paragraph",
    expect: 2,
    documentXml: doc(
      filler(17) + para("W", { lines: 3, widowControl: false }) + filler(16, "T"),
      sectPr(),
    ),
  },
  section_next_page: {
    description: "next-page section break",
    expect: 2,
    documentXml: doc(
      filler(2) + para("END1", { sect: sectPr() }) + filler(2, "S"),
      sectPr({ type: "nextPage" }),
    ),
  },
  section_continuous: {
    description: "continuous section break stays on the page",
    expect: 1,
    documentXml: doc(
      filler(2) + para("END1", { sect: sectPr() }) + filler(2, "S"),
      sectPr({ type: "continuous" }),
    ),
  },
  section_even_page: {
    description: "even-page section break after page 1 starts on page 2",
    expect: 2,
    documentXml: doc(
      filler(2) + para("END1", { sect: sectPr() }) + filler(2, "S"),
      sectPr({ type: "evenPage" }),
    ),
  },
  section_odd_page: {
    description:
      "odd-page section break after page 1 skips page 2 and starts on page 3",
    expect: 3,
    documentXml: doc(
      filler(2) + para("END1", { sect: sectPr() }) + filler(2, "S"),
      sectPr({ type: "oddPage" }),
    ),
  },
  columns_balance_before_continuous: {
    description:
      "a 2-column section balances before a continuous break, leaving room for 8 more lines on page 1",
    expect: 1,
    documentXml: doc(
      filler(19, "A") +
        para("ENDA", { sect: sectPr({ cols: 2 }) }) +
        filler(8, "B"),
      sectPr({ type: "continuous" }),
    ),
  },
  columns_next_page_not_balanced: {
    description:
      "a 2-column section followed by a next-page section is not balanced: A11 stays in column 1 (index 0)",
    markers: ["A11", "A19"],
    documentXml: doc(
      filler(19, "A") +
        para("ENDA", { sect: sectPr({ cols: 2 }) }) +
        filler(2, "B"),
      sectPr({ type: "nextPage" }),
    ),
  },
  columns_document_end_not_balanced: {
    description:
      "a 2-column final section is not balanced at the document end: A11 stays in column 1",
    markers: ["A11", "A19"],
    documentXml: doc(filler(19, "A") + para("ENDA"), sectPr({ cols: 2 })),
  },
  columns_balanced_before_continuous_markers: {
    description:
      "a 2-column section before a continuous section is balanced: A11 moves to column 2",
    markers: ["A11", "A19"],
    documentXml: doc(
      filler(19, "A") +
        para("ENDA", { sect: sectPr({ cols: 2 }) }) +
        filler(2, "B"),
      sectPr({ type: "continuous" }),
    ),
  },
  mirror_margins_on: {
    description:
      "mirrorMargins with left 2160 / right 720 twips: page 2 swaps them (M2 starts 108pt from the left edge)",
    markers: ["M1", "M2"],
    settingsXml: '<w:mirrorMargins/>',
    documentXml: doc(
      para("M1") + para("M2", { pageBreakBefore: true }),
      sectPr({ margins: { left: 2160, right: 720 } }),
    ),
  },
  mirror_margins_off: {
    description: "the same document without mirrorMargins keeps the left margin on page 2",
    markers: ["M1", "M2"],
    documentXml: doc(
      para("M1") + para("M2", { pageBreakBefore: true }),
      sectPr({ margins: { left: 2160, right: 720 } }),
    ),
  },
  line_numbers_continuous: {
    description: "lnNumType countBy=1 restart=continuous across 20 lines: page 2 shows 19, 20",
    documentXml: doc(filler(20), sectPr({ extra: '<w:lnNumType w:countBy="1" w:restart="continuous"/>' })),
  },
  line_numbers_restart_page: {
    description: "restart=newPage: page 2 numbers restart at 1",
    documentXml: doc(filler(20), sectPr({ extra: '<w:lnNumType w:countBy="1" w:restart="newPage"/>' })),
  },
  line_numbers_count_by_5: {
    description: "countBy=5 prints only every fifth number",
    documentXml: doc(filler(12), sectPr({ extra: '<w:lnNumType w:countBy="5" w:restart="continuous"/>' })),
  },
  line_numbers_start_and_suppress: {
    description: "start=10 and a suppressed paragraph: the suppressed line gets no number and is not counted",
    documentXml: doc(
      para("A1") + para("A2", { spacing: "<w:suppressLineNumbers/>" + SPACING }) + para("A3"),
      sectPr({ extra: '<w:lnNumType w:countBy="1" w:start="10" w:restart="continuous"/>' }),
    ),
  },
  table_header_repeats: {
    description: "36 exact rows with a repeated header row need three pages",
    expect: 3,
    documentXml: doc(table(36, { header: true }) + para("AFTER"), sectPr()),
  },
  table_without_header: {
    description: "the same table without a header row fits two pages",
    expect: 2,
    documentXml: doc(table(36) + para("AFTER"), sectPr()),
  },
  line_grid_snaps_lines: {
    description:
      "22 automatic-spaced lines on an 18pt line grid wrap to a second page",
    expect: 2,
    documentXml: doc(
      Array.from({ length: 22 }, (_, i) =>
        para(`G${i + 1}`, { spacing: '<w:spacing w:before="0" w:after="0"/>' }),
      ).join(""),
      sectPr({ grid: 360 }),
    ),
  },
  no_line_grid_control: {
    description: "the same 22 lines without a grid fit one page",
    expect: 1,
    documentXml: doc(
      Array.from({ length: 22 }, (_, i) =>
        para(`G${i + 1}`, { spacing: '<w:spacing w:before="0" w:after="0"/>' }),
      ).join(""),
      sectPr(),
    ),
  },
  line_grid_exact_spacing: {
    description:
      "22 exact 14pt lines on an 18pt grid (Word ignores the grid for exact spacing?)",
    expect: undefined,
    documentXml: doc(
      Array.from({ length: 22 }, (_, i) =>
        para(`G${i + 1}`, {
          spacing: '<w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="exact"/>',
        }),
      ).join(""),
      sectPr({ grid: 360 }),
    ),
  },
  page_break_after_full_page: {
    description:
      "18 lines fill the page, then a paragraph holding only a page break, then one line",
    expect: undefined,
    documentXml: doc(
      filler(18) +
        para("", { inner: '<w:r><w:br w:type="page"/></w:r>' }) +
        para("AFTER"),
      sectPr(),
    ),
  },
  space_before_at_page_top: {
    description:
      "page-break-before paragraph with 40pt space before: 18 lines, then it plus 16 more lines",
    expect: undefined,
    documentXml: doc(
      filler(18) +
        para("SB", {
          pageBreakBefore: true,
          spacing: '<w:spacing w:before="800" w:after="0" w:line="400" w:lineRule="exact"/>',
        }) +
        filler(17, "T"),
      sectPr(),
    ),
  },
  kerning_on: {
    description:
      "9 Times 12pt paragraphs full of kerning pairs with w:kern: each fits 2 lines kerned (18 lines, 1 page), 3 unkerned",
    expect: 1,
    documentXml: doc(timesParagraphs(9, KERN_TEXT, { kern: true }), sectPr()),
  },
  kerning_off: {
    description:
      'the same paragraphs with w:kern="0" are not kerned: 3 lines each (27 lines, 2 pages). (Without any w:kern WordCraft falls back to its own kerned default when the file has no styles.xml.)',
    expect: 2,
    documentXml: doc(timesParagraphs(9, KERN_TEXT, { kern: 0 }), sectPr()),
  },
  justify_space_shrink_mode15: {
    description:
      "18 justified one-line-with-shrink paragraphs in compatibility mode 15: spaces shrink, 18 lines, 1 page",
    expect: 1,
    settingsXml: COMPAT_15,
    documentXml: doc(timesParagraphs(18, SHRINK_TEXT, { justify: true }), sectPr()),
  },
  justify_space_shrink_legacy: {
    description: "the same paragraphs without compatibilityMode do not shrink: 2 lines each, 2 pages",
    expect: 2,
    documentXml: doc(timesParagraphs(18, SHRINK_TEXT, { justify: true }), sectPr()),
  },
  footnote_taller_than_remaining_space: {
    description: "12 lines, reference on the last, 8-line footnote",
    expect: undefined,
    footnotesXml: footnotes(8),
    documentXml: doc(filler(11) + refPara("REF") + filler(2, "T"), sectPr()),
  },
  footnote_taller_than_page: {
    description:
      "reference on line 3 with a 30-line footnote: the note must continue onto the next page",
    expect: undefined,
    footnotesXml: footnotes(30),
    documentXml: doc(filler(2) + refPara("REF") + filler(2, "T"), sectPr()),
  },
};

const CONTENT_TYPES = (hasFootnotes, hasSettings) =>
  '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  (hasFootnotes
    ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>'
    : "") +
  (hasSettings
    ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
    : "") +
  "</Types>";

/** Builds the fixture as a DOCX byte array. */
export async function buildDocx(fixture) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    CONTENT_TYPES(Boolean(fixture.footnotesXml), Boolean(fixture.settingsXml)),
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file("word/document.xml", fixture.documentXml);
  const rels = [];
  if (fixture.footnotesXml) {
    rels.push(`<Relationship Id="rId1" Type="${FOOTNOTES_RELS_TYPE}" Target="footnotes.xml"/>`);
    zip.file("word/footnotes.xml", fixture.footnotesXml);
  }
  if (fixture.settingsXml) {
    rels.push(
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>',
    );
    zip.file(
      "word/settings.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}>${fixture.settingsXml}</w:settings>`,
    );
  }
  if (rels.length) {
    zip.file(
      "word/_rels/document.xml.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        rels.join("") +
        "</Relationships>",
    );
  }
  return zip.generateAsync({ type: "nodebuffer" });
}
