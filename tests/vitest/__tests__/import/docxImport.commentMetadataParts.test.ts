import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { COMMENT_METADATA_PARTS } from "@/ooxml/word/commentMetadataParts.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const PEOPLE =
  '<w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:person w15:author="Ada"><w15:presenceInfo w15:userId="ada@example.com"/></w15:person></w15:people>';
const IDS =
  '<w16cid:commentsIds xmlns:w16cid="http://schemas.microsoft.com/office/word/2016/wordml/cid"><w16cid:commentId w16cid:paraId="ABCDEF01" w16cid:durableId="12345678"/></w16cid:commentsIds>';
const EXTENSIBLE =
  '<w16cex:commentsExtensible xmlns:w16cex="http://schemas.microsoft.com/office/word/2018/wordml/cex"><w16cex:commentExtensible w16cex:durableId="12345678" w16cex:dateUtc="2026-11-29T00:00:00Z"/></w16cex:commentsExtensible>';

function docx(rels: string, extra: Record<string, string> = {}): JSZip {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="${PKG}">${rels}</Relationships>`);
  for (const [path, xml] of Object.entries(extra)) {
    zip.file(path, xml);
  }
  return zip;
}

function modernRels(): string {
  return [
    `<Relationship Id="rIdP" Type="${COMMENT_METADATA_PARTS.people.relationshipType}" Target="meta/people.xml"/>`,
    `<Relationship Id="rIdI" Type="${COMMENT_METADATA_PARTS.commentsIds.relationshipType}" Target="meta/ids.xml"/>`,
    `<Relationship Id="rIdE" Type="${COMMENT_METADATA_PARTS.commentsExtensible.relationshipType}" Target="meta/ext.xml"/>`,
  ].join("");
}

function modernParts() {
  return {
    "word/meta/people.xml": PEOPLE,
    "word/meta/ids.xml": IDS,
    "word/meta/ext.xml": EXTENSIBLE,
  };
}

describe("modern comment metadata parts", () => {
  it("discovers parts by relationship type and re-emits them canonically", async () => {
    const zip = docx(modernRels(), modernParts());
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    expect(document.commentMetadataParts).toEqual({
      people: PEOPLE,
      commentsIds: IDS,
      commentsExtensible: EXTENSIBLE,
    });

    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    for (const kind of ["people", "commentsIds", "commentsExtensible"] as const) {
      const spec = COMMENT_METADATA_PARTS[kind];
      expect(await output.file(spec.path)?.async("string")).toBe(
        document.commentMetadataParts![kind],
      );
      expect(await output.file("[Content_Types].xml")?.async("string")).toContain(
        `PartName="/${spec.path}" ContentType="${spec.contentType}"`,
      );
    }
    const rels = await output.file("word/_rels/document.xml.rels")?.async("string");
    expect(rels).toContain(
      `Id="${COMMENT_METADATA_PARTS.people.relationshipId}" Type="${COMMENT_METADATA_PARTS.people.relationshipType}" Target="people.xml"`,
    );
    expect(rels).toContain(
      `Id="${COMMENT_METADATA_PARTS.commentsIds.relationshipId}" Type="${COMMENT_METADATA_PARTS.commentsIds.relationshipType}" Target="commentsIds.xml"`,
    );
  });

  it("ignores ambiguous, external and wrong-root relationships", async () => {
    const zip = docx(
      [
        `<Relationship Id="rIdP1" Type="${COMMENT_METADATA_PARTS.people.relationshipType}" Target="meta/people.xml"/>`,
        `<Relationship Id="rIdP2" Type="${COMMENT_METADATA_PARTS.people.relationshipType}" Target="meta/people2.xml"/>`,
        `<Relationship Id="rIdI" Type="${COMMENT_METADATA_PARTS.commentsIds.relationshipType}" Target="https://example.com/ids" TargetMode="External"/>`,
        `<Relationship Id="rIdE" Type="${COMMENT_METADATA_PARTS.commentsExtensible.relationshipType}" Target="meta/ext.xml"/>`,
      ].join(""),
      {
        ...modernParts(),
        "word/meta/people2.xml": PEOPLE,
        "word/meta/ext.xml": "<wrongRoot/>",
      },
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    expect(document.commentMetadataParts).toBeUndefined();
  });

  it("keeps original metadata parts and paths on source-backed export", async () => {
    const source = docx(modernRels(), modernParts());
    source.file(
      "[Content_Types].xml",
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    );
    source.file(
      "_rels/.rels",
      `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    );
    const buffer = await source.generateAsync({ type: "arraybuffer" });
    const document = await importDocxToEditorDocument(buffer);
    await attachDocxSourcePackage(document, buffer);
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(await output.file("word/meta/people.xml")?.async("string")).toBe(PEOPLE);
    expect(await output.file("word/meta/ids.xml")?.async("string")).toBe(IDS);
    expect(await output.file("word/meta/ext.xml")?.async("string")).toBe(
      EXTENSIBLE,
    );
    expect(await output.file("word/_rels/document.xml.rels")?.async("string")).toContain(
      COMMENT_METADATA_PARTS.people.relationshipType,
    );
  });
});
