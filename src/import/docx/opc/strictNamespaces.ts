import type JSZip from "jszip";

const strict = "http://purl.oclc.org/ooxml/";
const transitional = "http://schemas.openxmlformats.org/";
const namespaces = new Map([
  ["wordprocessingml/main", "wordprocessingml/2006/main"],
  ["officeDocument/relationships", "officeDocument/2006/relationships"],
  ["officeDocument/math", "officeDocument/2006/math"],
  [
    "officeDocument/extendedProperties",
    "officeDocument/2006/extended-properties",
  ],
  ["officeDocument/customProperties", "officeDocument/2006/custom-properties"],
  ["officeDocument/docPropsVTypes", "officeDocument/2006/docPropsVTypes"],
  ["officeDocument/customXml", "officeDocument/2006/customXml"],
  ...[
    "main",
    "picture",
    "wordprocessingDrawing",
    "lockedCanvas",
    "chart",
    "diagram",
    "chartDrawing",
  ].map((name): [string, string] => [
    "drawingml/" + name,
    "drawingml/2006/" + name,
  ]),
]);

// Only rewrite namespace declarations, graphic data URIs and relationship types. Document text,
// field instructions, external targets and embedded binary parts are untouched.
export function normalizeStrictXml(
  xml: string,
  relationships: boolean,
): string {
  if (!xml.includes(strict)) return xml;
  return xml.replace(
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^!>](?:[^"'<>]|"[^"]*"|'[^']*')*>/g,
    (tag) =>
      tag.replace(
        /([^\s=<>]+)\s*=\s*("[^"]*"|'[^']*')/g,
        (attribute, name: string, quoted: string) => {
          const value = quoted.slice(1, -1);
          if (!value.startsWith(strict)) return attribute;
          const path = value.slice(strict.length);
          if (
            relationships &&
            name === "Type" &&
            path.startsWith("officeDocument/relationships/")
          )
            return attribute
              .replace(strict, transitional)
              .replace(
                "officeDocument/relationships/",
                "officeDocument/2006/relationships/",
              );
          const graphicUri =
            name === "uri" && /^<(?:[\w.-]+:)?graphicData\s/.test(tag);
          if (!graphicUri && name !== "xmlns" && !name.startsWith("xmlns:"))
            return attribute;
          const mapped = namespaces.get(path);
          return mapped
            ? attribute.replace(value, transitional + mapped)
            : attribute;
        },
      ),
  );
}

export async function normalizeStrictPackage(zip: JSZip): Promise<void> {
  const main = await zip.file("word/document.xml")?.async("string");
  if (!main?.includes(strict + "wordprocessingml/main")) return;
  for (const entry of zip.file(/\.(?:xml|rels)$/i)) {
    const xml = await entry.async("string");
    const mapped = normalizeStrictXml(xml, entry.name.endsWith(".rels"));
    if (mapped !== xml) zip.file(entry.name, mapped);
  }
}
