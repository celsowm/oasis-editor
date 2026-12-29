import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseSettings } from "@/import/docx/settings.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { getDocumentSections } from "@/core/model.js";
import type { EditorBlockNode } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const RT =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const CORE_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
const PEOPLE_REL =
  "http://schemas.microsoft.com/office/2011/relationships/people";
const EXTENSIBLE_REL =
  "http://schemas.microsoft.com/office/2018/08/relationships/commentsExtensible";
const W15 = "http://schemas.microsoft.com/office/word/2012/wordml";
const W16CEX = "http://schemas.microsoft.com/office/word/2018/wordml/cex";

function settingsXml(inner: string): string {
  return `<w:settings xmlns:w="${W}">${inner}</w:settings>`;
}

async function buildFixture(settings: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const body = `<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Clause one.</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p>
<w:p><w:commentRangeStart w:id="2"/><w:ins w:id="10" w:author="Quill Ramsey" w:date="2026-03-04T05:06:07Z"><w:r><w:t>Added</w:t></w:r></w:ins><w:del w:id="11" w:author="Ona Vettel" w:date="2026-03-05T05:06:07Z"><w:r><w:delText>Removed</w:delText></w:r></w:del><w:commentRangeEnd w:id="2"/><w:r><w:commentReference w:id="2"/></w:r></w:p>`;
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>
  <Override PartName="/word/people.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml"/>
  <Override PartName="/word/commentsExtensible.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtensible+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rId1" Type="${RT}officeDocument" Target="word/document.xml"/>
  <Relationship Id="rIdCore" Type="${CORE_REL}" Target="docProps/core.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG}">
  <Relationship Id="rIdComments" Type="${RT}comments" Target="comments.xml"/>
  <Relationship Id="rIdSettings" Type="${RT}settings" Target="settings.xml"/>
  <Relationship Id="rIdPeople" Type="${PEOPLE_REL}" Target="people.xml"/>
  <Relationship Id="rIdExtensible" Type="${EXTENSIBLE_REL}" Target="commentsExtensible.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/comments.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="${W}">
  <w:comment w:id="1" w:author="Quill Ramsey" w:initials="QR" w:date="2026-03-01T10:00:00Z"><w:p><w:r><w:t>Check this.</w:t></w:r></w:p></w:comment>
  <w:comment w:id="2" w:author="Ona Vettel" w:initials="OV" w:date="2026-03-02T10:00:00Z"><w:p><w:r><w:t>Agreed.</w:t></w:r></w:p></w:comment>
</w:comments>`,
  );
  zip.file(
    "word/settings.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${W}"><w:zoom w:percent="125"/>${settings}</w:settings>`,
  );
  zip.file(
    "word/people.xml",
    `<w15:people xmlns:w15="${W15}"><w15:person w15:author="Quill Ramsey"><w15:presenceInfo w15:userId="quill@example.com"/></w15:person></w15:people>`,
  );
  zip.file(
    "word/commentsExtensible.xml",
    `<w16cex:commentsExtensible xmlns:w16cex="${W16CEX}"><w16cex:commentExtensible w16cex:durableId="12345678" w16cex:dateUtc="2026-11-29T00:00:00Z"/></w16cex:commentsExtensible>`,
  );
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Draft terms</dc:title><dc:creator>Quill Ramsey</dc:creator><cp:lastModifiedBy>Ona Vettel</cp:lastModifiedBy></cp:coreProperties>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

async function allXmlText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const texts: string[] = [];
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir && entry.name.endsWith(".xml")) {
      texts.push(await entry.async("string"));
    }
  }
  return texts.join("\n");
}

async function partText(
  buffer: ArrayBuffer,
  path: string,
): Promise<string | undefined> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.file(path)?.async("string");
}

function collectRevisionAuthors(blocks: EditorBlockNode[]): string[] {
  const authors: string[] = [];
  const visit = (nodes: EditorBlockNode[]): void => {
    for (const block of nodes) {
      if (block.type === "paragraph") {
        for (const run of block.runs) {
          if (run.revision) authors.push(run.revision.author);
        }
      } else if (block.type === "table") {
        for (const row of block.rows) {
          for (const cell of row.cells) visit(cell.blocks);
        }
      }
    }
  };
  visit(blocks);
  return authors;
}

describe("DOCX document privacy settings", () => {
  it("parses removePersonalInformation and removeDateAndTime", () => {
    const both = parseSettings(
      settingsXml("<w:removePersonalInformation/><w:removeDateAndTime/>"),
    );
    expect(both.removePersonalInformation).toBe(true);
    expect(both.removeDateAndTime).toBe(true);
    expect(
      parseSettings(settingsXml('<w:removePersonalInformation w:val="1"/>'))
        .removePersonalInformation,
    ).toBe(true);
    const off = parseSettings(
      settingsXml(
        '<w:removePersonalInformation w:val="0"/><w:removeDateAndTime w:val="false"/>',
      ),
    );
    expect(off.removePersonalInformation).toBe(false);
    expect(off.removeDateAndTime).toBe(false);
    const absent = parseSettings(settingsXml(""));
    expect(absent.removePersonalInformation).toBeUndefined();
    expect(absent.removeDateAndTime).toBeUndefined();
  });

  it("redacts names, initials and annotation dates on save while keeping the open model", async () => {
    const document = await importDocxToEditorDocument(
      await buildFixture(
        "<w:removePersonalInformation/><w:removeDateAndTime/>",
      ),
    );
    expect(document.settings?.removePersonalInformation).toBe(true);
    expect(document.settings?.removeDateAndTime).toBe(true);
    const ona = Object.values(document.comments?.items ?? {}).find(
      (comment) => comment.author === "Ona Vettel",
    );
    expect(ona?.date).toBeDefined();
    expect(
      collectRevisionAuthors(getDocumentSections(document)[0]!.blocks),
    ).toEqual(["Quill Ramsey", "Ona Vettel"]);

    const exported = await exportEditorDocumentToDocx(document);
    const all = await allXmlText(exported);
    for (const personal of [
      "Quill Ramsey",
      "Ona Vettel",
      '"QR"',
      '"OV"',
      "quill@example.com",
      "w:date=",
      "dateUtc=",
      "2026-03-0",
      "2026-11-29",
    ]) {
      expect(all).not.toContain(personal);
    }

    const comments = await partText(exported, "word/comments.xml");
    expect(comments?.match(/w:author="Author"/g)?.length).toBe(2);
    expect(comments?.match(/w:initials="A"/g)?.length).toBe(2);

    const body = await partText(exported, "word/document.xml");
    expect(body).toContain("<w:ins ");
    expect(body).toContain("<w:del ");
    expect(body?.match(/w:author="Author"/g)?.length).toBe(2);

    const people = await partText(exported, "word/people.xml");
    expect(people).toContain('w15:author="Author"');
    expect(people).not.toContain("quill@example.com");

    const core = await partText(exported, "docProps/core.xml");
    expect(core).not.toContain("dc:creator");
    expect(core).not.toContain("cp:lastModifiedBy");
    expect(core).toContain("Draft terms");

    const settings = await partText(exported, "word/settings.xml");
    const zoom = settings?.indexOf("w:zoom") ?? -1;
    const personal = settings?.indexOf("<w:removePersonalInformation/>") ?? -1;
    const dates = settings?.indexOf("<w:removeDateAndTime/>") ?? -1;
    expect(zoom).toBeGreaterThanOrEqual(0);
    expect(personal).toBeGreaterThan(zoom);
    expect(dates).toBeGreaterThan(personal);

    const reopened = await importDocxToEditorDocument(exported);
    expect(reopened.settings?.removePersonalInformation).toBe(true);
    expect(reopened.settings?.removeDateAndTime).toBe(true);

    // Export never mutates the editor's in-memory names or dates.
    expect(ona?.author).toBe("Ona Vettel");
    expect(ona?.date).toBeDefined();
    expect(
      collectRevisionAuthors(getDocumentSections(document)[0]!.blocks),
    ).toEqual(["Quill Ramsey", "Ona Vettel"]);
  });

  it("applies each privacy setting independently", async () => {
    const datesOnly = await importDocxToEditorDocument(
      await buildFixture("<w:removeDateAndTime/>"),
    );
    expect(datesOnly.settings?.removePersonalInformation).toBeUndefined();
    expect(datesOnly.settings?.removeDateAndTime).toBe(true);
    const datesOnlyExport = await exportEditorDocumentToDocx(datesOnly);
    const datesOnlyAll = await allXmlText(datesOnlyExport);
    expect(datesOnlyAll).not.toContain("w:date=");
    expect(datesOnlyAll).not.toContain("dateUtc=");
    expect(datesOnlyAll).not.toContain("2026-03-0");
    expect(datesOnlyAll).toContain("Quill Ramsey");
    expect(datesOnlyAll).toContain("Ona Vettel");
    expect(await partText(datesOnlyExport, "docProps/core.xml")).toMatch(
      /<dc:creator\b[^>]*>Quill Ramsey<\/dc:creator>/,
    );
    expect(await partText(datesOnlyExport, "word/settings.xml")).not.toContain(
      "removePersonalInformation",
    );

    const namesOnly = await importDocxToEditorDocument(
      await buildFixture('<w:removePersonalInformation w:val="1"/>'),
    );
    const namesOnlyExport = await exportEditorDocumentToDocx(namesOnly);
    const namesOnlyAll = await allXmlText(namesOnlyExport);
    for (const personal of [
      "Quill Ramsey",
      "Ona Vettel",
      '"QR"',
      '"OV"',
      "quill@example.com",
    ]) {
      expect(namesOnlyAll).not.toContain(personal);
    }
    expect(namesOnlyAll.match(/w:date=/g)?.length).toBe(4);
    expect(namesOnlyAll).toContain("2026-03-0");
    expect(namesOnlyAll).toContain('w16cex:dateUtc="2026-11-29T00:00:00Z"');
    expect(await partText(namesOnlyExport, "word/settings.xml")).not.toContain(
      "removeDateAndTime",
    );
  });

  it("preserves metadata when both settings are absent or explicitly off", async () => {
    for (const settings of [
      "",
      '<w:removePersonalInformation w:val="0"/><w:removeDateAndTime w:val="false"/>',
    ]) {
      const document = await importDocxToEditorDocument(
        await buildFixture(settings),
      );
      expect(document.settings?.removePersonalInformation).not.toBe(true);
      expect(document.settings?.removeDateAndTime).not.toBe(true);
      const exported = await exportEditorDocumentToDocx(document);
      const all = await allXmlText(exported);
      expect(all).toContain("Quill Ramsey");
      expect(all).toContain("Ona Vettel");
      expect(all).toContain('w:initials="OV"');
      expect(all.match(/w:date=/g)?.length).toBe(4);
      expect(await partText(exported, "docProps/core.xml")).toMatch(
        /<cp:lastModifiedBy\b[^>]*>Ona Vettel<\/cp:lastModifiedBy>/,
      );
      const settingsPart = await partText(exported, "word/settings.xml");
      expect(settingsPart).not.toContain("removeDateAndTime");
      expect(settingsPart).not.toContain("removePersonalInformation");
    }
  });

  it("redacts source-backed output and drops disabled privacy flags without losing siblings", async () => {
    const buffer = await buildFixture(
      '<w:removePersonalInformation/><w:removeDateAndTime/><w:defaultTabStop w:val="720"/><w15:opaqueSetting xmlns:w15="' +
        W15 +
        '" w15:val="keep"/>',
    );
    const document = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(document, buffer);

    const redactedBuffer =
      await exportEditorDocumentToDocxPreservingSource(document);
    const redactedAll = await allXmlText(redactedBuffer);
    for (const personal of [
      "Quill Ramsey",
      "Ona Vettel",
      '"QR"',
      '"OV"',
      "quill@example.com",
      "w:date=",
      "dateUtc=",
      "2026-03-0",
    ]) {
      expect(redactedAll).not.toContain(personal);
    }
    const redactedSettings = await partText(
      redactedBuffer,
      "word/settings.xml",
    );
    expect(redactedSettings).toContain("<w:removePersonalInformation/>");
    expect(redactedSettings).toContain("<w:removeDateAndTime/>");
    expect(redactedSettings).toContain("w:defaultTabStop");
    expect(redactedSettings).toContain("w15:opaqueSetting");
    expect(await partText(redactedBuffer, "word/comments.xml")).toContain(
      'w:author="Author"',
    );
    expect(await partText(redactedBuffer, "word/comments.xml")).toContain(
      'w:initials="A"',
    );
    const redactedCore = await partText(redactedBuffer, "docProps/core.xml");
    expect(redactedCore).not.toContain("dc:creator");
    expect(redactedCore).not.toContain("cp:lastModifiedBy");
    expect(redactedCore).toContain("Draft terms");

    const reopened = await importDocxToEditorDocument(redactedBuffer);
    expect(reopened.settings?.removePersonalInformation).toBe(true);
    expect(reopened.settings?.removeDateAndTime).toBe(true);

    document.settings = {
      ...document.settings,
      removePersonalInformation: undefined,
      removeDateAndTime: undefined,
    };
    const restoredBuffer =
      await exportEditorDocumentToDocxPreservingSource(document);
    const restoredAll = await allXmlText(restoredBuffer);
    expect(restoredAll).toContain("Quill Ramsey");
    expect(restoredAll).toContain("Ona Vettel");
    expect(restoredAll.match(/w:date=/g)?.length).toBe(4);
    const restoredSettings = await partText(
      restoredBuffer,
      "word/settings.xml",
    );
    expect(restoredSettings).not.toContain("removeDateAndTime");
    expect(restoredSettings).not.toContain("removePersonalInformation");
    expect(restoredSettings).toContain("w:defaultTabStop");
    expect(restoredSettings).toContain("w15:opaqueSetting");
  });
});
