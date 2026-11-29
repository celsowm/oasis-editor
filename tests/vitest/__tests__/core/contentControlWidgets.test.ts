import { describe, expect, it } from "vitest";
import type { EditorDocxSourcePackage } from "@/core/model/types/docxSourcePackage.js";
import {
  describeContentControlWidget,
  describeContentControlWithGlossary,
  findGlossaryXml,
  resolveGlossaryBuildingBlock,
} from "@/core/document/contentControlWidgets.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const glossary = (text: string): string =>
  `<?xml version="1.0"?><w:glossaryDocument xmlns:w="${W}"><w:docParts><w:docPart><w:docPartPr><w:name w:val="StandardClause"/></w:docPartPr><w:docPartBody><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>`;

const source = (data: string): EditorDocxSourcePackage =>
  ({
    format: "docx",
    mainDocumentPart: "word/document.xml",
    contentTypes: {},
    rootRelationships: [],
    parts: { "word/glossary/document.xml": { data } },
  }) as unknown as EditorDocxSourcePackage;

describe("content-control widgets and glossary resolution", () => {
  it("describes picture, group and glossary-backed controls", () => {
    expect(
      describeContentControlWidget({ subtype: { kind: "picture" } }),
    ).toMatchObject({ kind: "picture", textEditable: false, glossaryBacked: false });
    expect(
      describeContentControlWidget({ subtype: { kind: "group" } }),
    ).toMatchObject({ kind: "group", textEditable: false });
    expect(
      describeContentControlWidget({
        subtype: { kind: "picture" },
        placeholderDocPart: "StandardClause",
      }).glossaryBacked,
    ).toBe(true);
    expect(describeContentControlWidget({}).textEditable).toBe(true);
  });

  it("resolves a building block by docPart name without executing content", () => {
    const packageSource = source(glossary("Clause text"));
    expect(findGlossaryXml(packageSource)).toContain("StandardClause");
    expect(
      resolveGlossaryBuildingBlock(packageSource, "StandardClause"),
    ).toBe("Clause text");
    expect(
      describeContentControlWithGlossary(
        { subtype: { kind: "group" }, placeholderDocPart: "StandardClause" },
        packageSource,
      ).resolvedText,
    ).toBe("Clause text");
  });

  it("fails closed on missing or malformed glossary data", () => {
    expect(resolveGlossaryBuildingBlock(undefined, "StandardClause")).toBeUndefined();
    expect(
      resolveGlossaryBuildingBlock(source(glossary("Clause text")), "Unknown"),
    ).toBeUndefined();
    expect(resolveGlossaryBuildingBlock(source("<broken"), "StandardClause")).toBeUndefined();
    expect(
      describeContentControlWithGlossary(
        { placeholderDocPart: "StandardClause" },
        undefined,
      ).resolvedText,
    ).toBeUndefined();
  });
});
