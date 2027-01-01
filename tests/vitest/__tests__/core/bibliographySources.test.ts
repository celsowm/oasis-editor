import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { parseBibliographySources } from "@/import/docx/bibliographySources.js";
import { buildBibliographySourcesXml } from "@/export/docx/bibliographySourcesXml.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import {
  addBibliographySource,
  removeBibliographySource,
  setBibliographyStyle,
} from "@/core/commands/bibliographySources.js";
import type { EditorBibliographySources } from "@/core/model.js";

const B = "http://schemas.openxmlformats.org/officeDocument/2006/bibliography";

const SOURCES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<b:Sources xmlns:b="${B}" xmlns="${B}" StyleName="MLA" SelectedStyle="\MLA.XSL">
  <b:Source>
    <b:Tag>Riv21</b:Tag>
    <b:SourceType>Book</b:SourceType>
    <b:Author>
      <b:Author>
        <b:NameList>
          <b:Person><b:Last>Rivera</b:Last><b:First>Alex</b:First></b:Person>
          <b:Person><b:Last>Chen</b:Last><b:First>Mei</b:First><b:Middle>L.</b:Middle></b:Person>
        </b:NameList>
      </b:Author>
    </b:Author>
    <b:Title>Shared Spaces</b:Title>
    <b:Year>2021</b:Year>
    <b:City>Portland</b:City>
    <b:Publisher>Harbor Books</b:Publisher>
  </b:Source>
  <b:Source>
    <b:Tag>Web19</b:Tag>
    <b:SourceType>InternetSite</b:SourceType>
    <b:Author>
      <b:Author>
        <b:NameList>
          <b:Person><b:Last>Okafor</b:Last><b:First>Ada</b:First></b:Person>
        </b:NameList>
      </b:Author>
    </b:Author>
    <b:Title>Dockyards of the north</b:Title>
    <b:Year>2019</b:Year>
    <b:URL>https://example.org/docks</b:URL>
    <b:YearAccessed>2024</b:YearAccessed>
    <b:MonthAccessed>May</b:MonthAccessed>
    <b:DayAccessed>17</b:DayAccessed>
    <b:StandardNumber>10.1234/x</b:StandardNumber>
  </b:Source>
  <b:Source>
    <b:SourceType>Book</b:SourceType>
  </b:Source>
</b:Sources>`;

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Body</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

async function buildSourcesDocx(
  sourcesXml = SOURCES_XML,
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("customXml/item1.xml", sourcesXml);
  zip.file(
    "customXml/_rels/item1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/>
</Relationships>`,
  );
  zip.file(
    "customXml/itemProps1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{3315B9A8-2323-4554-B8B2-1234567890AB}">
  <ds:schemaRefs>
    <ds:schemaRef ds:uri="${B}"/>
  </ds:schemaRefs>
</ds:datastoreItem>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

function sourcesPart(buffer: ArrayBuffer): Promise<string> {
  return JSZip.loadAsync(buffer).then((zip) =>
    zip.file("customXml/item1.xml")!.async("string"),
  );
}

describe("bibliography sources (b:Sources)", () => {
  it("parses b:Sources into the bibliography source registry", async () => {
    const document = await importDocxToEditorDocument(await buildSourcesDocx());
    const registry = document.bibliographySources!;
    expect(registry.style).toBe("MLA");
    expect(registry.order).toHaveLength(2);
    const book = registry.items[registry.order[0]!]!;
    expect(book).toMatchObject({
      id: "Riv21",
      docxTagHint: "Riv21",
      kind: "book",
      author: "Rivera, Alex; Chen, Mei L.",
      title: "Shared Spaces",
      year: "2021",
      city: "Portland",
      publisher: "Harbor Books",
    });
    const web = registry.items[registry.order[1]!]!;
    expect(web).toMatchObject({
      id: "Web19",
      kind: "website",
      author: "Okafor, Ada",
      title: "Dockyards of the north",
      year: "2019",
      url: "https://example.org/docks",
      doi: "10.1234/x",
    });
    expect(web.accessed).toBe("2024-May-17");
    // The empty b:Source is dropped.
    expect(registry.order).not.toContain(expect.stringMatching(/^untagged-/));
  });

  it("serializes b:Sources back at the XML level", () => {
    const registry: EditorBibliographySources = {
      items: {
        Riv21: {
          id: "Riv21",
          kind: "book",
          author: "Rivera, Alex",
          title: "Shared Spaces",
          year: "2021",
        },
      },
      order: ["Riv21"],
      style: "MLA",
    };
    const xml = buildBibliographySourcesXml(registry);
    expect(xml).toContain('StyleName="MLA"');
    expect(xml).toContain("<b:Tag>Riv21</b:Tag>");
    expect(xml).toContain("<b:SourceType>Book</b:SourceType>");
    expect(xml).toContain("<b:Title>Shared Spaces</b:Title>");
    expect(xml).toContain("<b:Year>2021</b:Year>");
    const reparsed = parseBibliographySources(xml)!;
    expect(reparsed.items.Riv21!.title).toBe("Shared Spaces");
  });

  it("round-trips bibliography sources through canonical DOCX export", async () => {
    const document = await importDocxToEditorDocument(await buildSourcesDocx());
    const exported = await exportEditorDocumentToDocx(document);
    const sourcesXml = await sourcesPart(exported);
    expect(sourcesXml).toContain("<b:Tag>Riv21</b:Tag>");
    expect(sourcesXml).toContain("<b:Tag>Web19</b:Tag>");
    expect(sourcesXml).toContain('StyleName="MLA"');
    expect(sourcesXml).not.toContain(
      "<b:SourceType>Book</b:SourceType>".repeat(3),
    );
    // The empty source is dropped on round-trip.
    expect(sourcesXml.match(/<b:Source>/g) ?? []).toHaveLength(2);

    const reimported = await importDocxToEditorDocument(exported);
    const registry = reimported.bibliographySources!;
    expect(registry.order).toHaveLength(2);
    expect(registry.items.Riv21!.title).toBe("Shared Spaces");
    expect(registry.items.Web19!.url).toBe("https://example.org/docks");
    expect(registry.style).toBe("MLA");
  });

  it("omits the b:Sources part when the registry is empty", async () => {
    const document = await importDocxToEditorDocument(await buildSourcesDocx());
    const cleared = {
      ...document,
      bibliographySources: { items: {}, order: [] },
    };
    const exported = await exportEditorDocumentToDocx(cleared);
    const zip = await JSZip.loadAsync(exported);
    expect(zip.file("customXml/item1.xml")).toBeNull();
  });

  describe("source manager commands", () => {
    it("adds a source to the registry", async () => {
      const document = await importDocxToEditorDocument(
        await buildSourcesDocx(),
      );
      const state = createEditorStateFromDocument(document);
      const next = addBibliographySource(state, {
        id: "New25",
        kind: "article",
        author: "Doe, Jane",
        title: "A New Article",
        year: "2025",
        journal: "Studies",
      });
      const registry = next.document.bibliographySources!;
      expect(registry.order).toHaveLength(3);
      expect(registry.items.New25!.title).toBe("A New Article");
      expect(registry.items.New25!.kind).toBe("article");
      // Existing sources are untouched.
      expect(registry.items.Riv21!.title).toBe("Shared Spaces");
    });

    it("edits an existing source matched by tag", async () => {
      const document = await importDocxToEditorDocument(
        await buildSourcesDocx(),
      );
      const state = createEditorStateFromDocument(document);
      const next = addBibliographySource(state, {
        id: "Riv21",
        kind: "book",
        title: "Shared Spaces Revised",
      });
      expect(next.document.bibliographySources!.items.Riv21!.title).toBe(
        "Shared Spaces Revised",
      );
      expect(next.document.bibliographySources!.order).toHaveLength(2);
    });

    it("removes a source by id", async () => {
      const document = await importDocxToEditorDocument(
        await buildSourcesDocx(),
      );
      const state = createEditorStateFromDocument(document);
      const next = removeBibliographySource(state, "Riv21");
      const registry = next.document.bibliographySources!;
      expect(registry.order).toHaveLength(1);
      expect(registry.items.Riv21).toBeUndefined();
      expect(registry.items.Web19).toBeDefined();
      // Removing an unknown id is a no-op.
      expect(removeBibliographySource(state, "nope")).toBe(state);
    });

    it("sets and clears the bibliography style", async () => {
      const document = await importDocxToEditorDocument(
        await buildSourcesDocx(),
      );
      const state = createEditorStateFromDocument(document);
      const styled = setBibliographyStyle(state, "APA");
      expect(styled.document.bibliographySources!.style).toBe("APA");
      const cleared = setBibliographyStyle(styled, null);
      expect(cleared.document.bibliographySources!.style).toBeUndefined();
      // No registry is a no-op.
      const plain = createEditorStateFromDocument(
        await importDocxToEditorDocument(await buildSourcesDocx("")),
      );
      expect(setBibliographyStyle(plain, "APA")).toBe(plain);
    });
  });
});
