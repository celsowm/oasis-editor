#!/usr/bin/env node
/** Generate controlled section-break DOCX fixtures for the WordCraft oracle. */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const out = resolve(process.argv[2] ?? "test-results/ooxml/section-fixtures");
mkdirSync(out, { recursive: true });

const sect = (type, extra = "") =>
  `<w:sectPr><w:type w:val="${type}"/>${extra}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;

const fixtures = {
  "break-nextPage": {
    first: sect("nextPage"),
    last: sect("nextPage"),
  },
  "break-continuous": {
    first: sect("continuous"),
    last: sect("continuous"),
  },
  "break-evenPage": {
    first: sect("evenPage"),
    last: sect("evenPage"),
  },
  "break-oddPage": {
    first: sect("oddPage"),
    last: sect("oddPage"),
  },
  "restart-page-number": {
    first: sect("nextPage"),
    last: sect("nextPage", '<w:pgNumType w:start="1"/>'),
  },
  // WordCraft 0.18.1 measures a nextColumn *section* break as a page break,
  // even when the owning section is multi-column. Per-paragraph hard column
  // breaks (w:br w:type="column") are the supported in-page column flow.
  "break-nextColumn": {
    first: sect("nextColumn"),
    last: sect("nextColumn"),
  },
  "break-nextColumn-multicolumn": {
    first: sect("nextColumn", '<w:cols w:num="2" w:space="708"/>'),
    last: sect("nextColumn", '<w:cols w:num="2" w:space="708"/>'),
  },
};

for (const [name, { first, last }] of Object.entries(fixtures)) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body><w:p><w:pPr>${first}</w:pPr><w:r><w:t>First section</w:t></w:r></w:p><w:p><w:r><w:t>Second section</w:t></w:r></w:p>${last}</w:body></w:document>`,
  );
  writeFileSync(
    resolve(out, `${name}.docx`),
    await zip.generateAsync({ type: "nodebuffer" }),
  );
}
console.log(`Generated ${Object.keys(fixtures).length} section fixtures in ${out}`);
