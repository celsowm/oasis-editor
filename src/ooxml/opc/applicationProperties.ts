import type JSZip from "jszip";
import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { EditorDocument } from "@/core/model.js";
import { getBodyStatistics } from "@/core/document/bodyStatistics.js";
import {
  OPC_CONTENT_TYPES_PATH,
  OPC_ROOT_RELATIONSHIPS_PATH,
  parseOpcContentTypes,
  parseOpcRelationships,
  resolveOpcRelationships,
  serializeOpcContentTypes,
  serializeOpcRelationships,
} from "./packageXml.js";

const NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties";
const TYPE =
  "application/vnd.openxmlformats-officedocument.extended-properties+xml";
const DEFAULT_PATH = "docProps/app.xml";
const obsoleteProperties = new Set([
  "Pages",
  "Lines",
  "Characters",
  "CharactersWithSpaces",
  "TotalTime",
  "AppVersion",
]);

function updateProperties(
  xml: string,
  document: EditorDocument,
): string | undefined {
  if (xml.length > 1_048_576 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    return undefined;
  let parsed;
  try {
    parsed = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return undefined;
  }
  const root = parsed.documentElement;
  if (root?.namespaceURI !== NS || root.localName !== "Properties")
    return undefined;

  const { words, paragraphs } = getBodyStatistics(document);
  const values = new Map([
    ["Application", "Oasis Editor"],
    ["Words", String(words)],
    ["Paragraphs", String(paragraphs)],
  ]);
  // Update direct properties only. Nested vectors and foreign extensions
  // can use the same local names and must retain their original content.
  const written = new Set<string>();
  for (let child = root.firstChild; child;) {
    const next = child.nextSibling;
    if (child.nodeType === 1 && child.namespaceURI === NS) {
      const element = child as XmlElement;
      const name = element.localName ?? "";
      const value = values.get(name);
      if (value !== undefined) {
        element.textContent = value;
        written.add(name);
      } else if (
        obsoleteProperties.has(name) ||
        ((name === "Company" || name === "Manager") &&
          document.settings?.removePersonalInformation)
      ) {
        root.removeChild(element);
      }
    }
    child = next;
  }
  for (const [name, value] of values) {
    if (written.has(name)) continue;
    const element = parsed.createElementNS(
      NS,
      root.prefix ? root.prefix + ":" + name : name,
    );
    element.textContent = value;
    root.appendChild(element);
  }
  return new XMLSerializer().serializeToString(parsed);
}

/** Write into the final package, after source part relocation and merging. */
export async function writePackageApplicationProperties(
  zip: JSZip,
  document: EditorDocument,
): Promise<void> {
  const relationships = resolveOpcRelationships(
    null,
    parseOpcRelationships(
      await zip.file(OPC_ROOT_RELATIONSHIPS_PATH)?.async("string"),
    ),
  );
  const related = relationships.filter((rel) => rel.type === REL);
  if (related.length > 1) return;
  const existing = related[0];
  const path = existing ? existing.resolvedTarget : DEFAULT_PATH;
  if (!path) return;
  const entry = zip.file(path);
  // An unrelated part at the default path is not an application property part.
  if (!existing && entry) return;
  const original = entry
    ? await entry.async("string")
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="${NS}"><DocSecurity>0</DocSecurity></Properties>`;
  const updated = updateProperties(original, document);
  if (!updated) return;
  zip.file(path, updated);

  if (!existing) {
    const ids = new Set(relationships.map((rel) => rel.id));
    let id = "rIdAppProperties";
    for (let i = 1; ids.has(id); i++) id = "rIdAppProperties" + i;
    relationships.push({ id, type: REL, target: path });
    zip.file(
      OPC_ROOT_RELATIONSHIPS_PATH,
      serializeOpcRelationships(relationships),
    );
  }
  const types = parseOpcContentTypes(
    await zip.file(OPC_CONTENT_TYPES_PATH)?.async("string"),
  );
  if (types.overrides[path] !== TYPE) {
    types.overrides[path] = TYPE;
    zip.file(OPC_CONTENT_TYPES_PATH, serializeOpcContentTypes(types));
  }
}
