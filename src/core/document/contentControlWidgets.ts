/**
 * OX-012 slice B — descriptive widget metadata and bounded glossary
 * resolution for picture/group/building-block content controls.
 *
 * This module does not paint widgets or claim Word visual fidelity. It gives
 * the editor a deterministic way to describe what a control can hold and to
 * resolve a `w:placeholder/w:docPart` name against an imported glossary part.
 * Missing or malformed glossary data fails closed to `undefined`.
 */
import { DOMParser } from "@xmldom/xmldom";
import type { EditorDocxSourcePackage } from "@/core/model/types/docxSourcePackage.js";
import type { EditorSdtPr } from "@/core/model/types/nodes.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export interface ContentControlWidgetDescriptor {
  kind: string;
  /** Whether direct text editing is meaningful for the control. */
  textEditable: boolean;
  /** Whether the control content comes from a glossary building block. */
  glossaryBacked: boolean;
}

const DESCRIPTORS: Readonly<Record<string, ContentControlWidgetDescriptor>> = {
  text: { kind: "text", textEditable: true, glossaryBacked: false },
  richText: { kind: "richText", textEditable: true, glossaryBacked: false },
  picture: { kind: "picture", textEditable: false, glossaryBacked: false },
  group: { kind: "group", textEditable: false, glossaryBacked: false },
  equation: { kind: "equation", textEditable: false, glossaryBacked: false },
  citation: { kind: "citation", textEditable: true, glossaryBacked: false },
  bibliography: {
    kind: "bibliography",
    textEditable: true,
    glossaryBacked: false,
  },
  comboBox: { kind: "comboBox", textEditable: false, glossaryBacked: false },
  dropDownList: {
    kind: "dropDownList",
    textEditable: false,
    glossaryBacked: false,
  },
  date: { kind: "date", textEditable: true, glossaryBacked: false },
  checkbox: { kind: "checkbox", textEditable: false, glossaryBacked: false },
  buildingBlock: {
    kind: "buildingBlock",
    textEditable: false,
    glossaryBacked: true,
  },
};

export function describeContentControlWidget(
  properties: EditorSdtPr,
): ContentControlWidgetDescriptor {
  const subtype = properties.subtype?.kind;
  const glossaryBacked =
    subtype === "buildingBlock" ||
    (!!properties.placeholderDocPart &&
      (subtype === "group" || subtype === "picture" || subtype === undefined));
  const base = DESCRIPTORS[subtype ?? "text"] ?? DESCRIPTORS.text!;
  return glossaryBacked ? { ...base, glossaryBacked: true } : base;
}

/** Find the glossary part in an imported package, if one exists. */
export function findGlossaryXml(
  source: EditorDocxSourcePackage | undefined,
): string | undefined {
  if (!source?.parts) return undefined;
  const path = Object.keys(source.parts).find(
    (candidate) =>
      /^word\/glossary\/document\.xml$/i.test(candidate) ||
      /word\/glossary\/.*document\.xml$/i.test(candidate),
  );
  return path ? source.parts[path]?.data : undefined;
}

/**
 * Resolve a building-block name to its glossary text. The match is by
 * `w:docPart/w:name/@w:val`; only text nodes from the matched part are read.
 */
export function resolveGlossaryBuildingBlock(
  source: EditorDocxSourcePackage | undefined,
  docPartName: string | undefined,
): string | undefined {
  if (!docPartName) return undefined;
  const xml = findGlossaryXml(source);
  if (!xml) return undefined;
  let document: ReturnType<DOMParser["parseFromString"]>;
  try {
    document = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return undefined;
  }
  if (document.getElementsByTagName("parsererror").length > 0) return undefined;
  const parts = Array.from(document.getElementsByTagNameNS(W, "docPart"));
  for (const part of parts) {
    const names = Array.from(part.getElementsByTagNameNS(W, "name"));
    const match = names.some(
      (name) => name.getAttributeNS(W, "val") === docPartName,
    );
    if (!match) continue;
    const content = part.getElementsByTagNameNS(W, "docPartBody")[0] ?? part;
    const text = (content.textContent ?? "").trim();
    return text.length > 0 && text.length <= 8192 ? text : undefined;
  }
  return undefined;
}

/** Typed metadata for a glossary-backed control, used by authoring UI. */
export function describeContentControlWithGlossary(
  properties: EditorSdtPr,
  source: EditorDocxSourcePackage | undefined,
): ContentControlWidgetDescriptor & { resolvedText?: string } {
  const descriptor = describeContentControlWidget(properties);
  const resolvedText = descriptor.glossaryBacked
    ? resolveGlossaryBuildingBlock(source, properties.placeholderDocPart)
    : undefined;
  return { ...descriptor, ...(resolvedText ? { resolvedText } : {}) };
}
