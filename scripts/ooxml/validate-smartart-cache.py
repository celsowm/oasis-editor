#!/usr/bin/env python3
"""Validate generated DiagramML parts and Microsoft drawing-cache XML.

Requires lxml, the pinned ECMA transitional XSDs (npm run ooxml:schemas),
and a local copy of the MS-ODRAWXML 5.6 schema page or schema XSD itself.
No network access or external XML entity resolution is used by this script.
"""

import argparse
from pathlib import Path
from zipfile import ZipFile

from lxml import etree, html

XSD = "http://www.w3.org/2001/XMLSchema"
DIAGRAM = "http://schemas.openxmlformats.org/drawingml/2006/diagram"
DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
DSP = "http://schemas.microsoft.com/office/drawing/2008/diagram"
IMPORTS = {
    DIAGRAM: "dml-diagram.xsd",
    DRAWING: "dml-main.xsd",
    REL: "shared-relationshipReference.xsd",
}


def drawing_schema(source: Path, schemas: Path) -> etree.XMLSchema:
    parser = etree.XMLParser(resolve_entities=False, no_network=True)
    if source.suffix.lower() == ".xsd":
        root = etree.parse(str(source), parser).getroot()
    else:
        blocks = html.parse(str(source)).xpath("//pre")
        text = next(
            (b.text_content().strip() for b in blocks
             if "<xsd:schema" in b.text_content() and DSP in b.text_content()),
            None,
        )
        if text is None:
            raise ValueError("Microsoft diagram extension schema not found")
        root = etree.fromstring(text.replace("\xa0", " ").encode(), parser)
    if root.get("targetNamespace") != DSP:
        raise ValueError("Unexpected diagram extension schema namespace")
    # Microsoft publishes modular import filenames; ECMA provides combined
    # transitional schemas with the same type definitions and namespaces.
    seen = set()
    for item in root.findall(f"{{{XSD}}}import"):
        namespace = item.get("namespace")
        if namespace in seen:
            root.remove(item)
        else:
            item.set("schemaLocation", IMPORTS[namespace])
            seen.add(namespace)
    rebased = etree.fromstring(
        etree.tostring(root), parser,
        base_url=(schemas.resolve() / "ms-diagram-cache.xsd").as_uri(),
    )
    return etree.XMLSchema(rebased)


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--schema-page", required=True, type=Path)
    cli.add_argument("--schemas", type=Path,
                     default=Path("test-results/ooxml/ecma/transitional"))
    cli.add_argument("docx", nargs="+", type=Path)
    args = cli.parse_args()
    parser = etree.XMLParser(resolve_entities=False, no_network=True)
    diagram = etree.XMLSchema(
        etree.parse(str(args.schemas / "dml-diagram.xsd"), parser)
    )
    cache = drawing_schema(args.schema_page, args.schemas)
    count = caches = extensions = 0
    for path in args.docx:
        with ZipFile(path) as package:
            for name in package.namelist():
                if not name.startswith("word/diagrams/") or not name.endswith(".xml"):
                    continue
                root = etree.fromstring(package.read(name), parser)
                schema = cache if root.tag == f"{{{DSP}}}drawing" else diagram
                schema.assertValid(root)
                count += 1
                caches += int(schema is cache)
                for extension in root.iter(f"{{{DSP}}}dataModelExt"):
                    cache.assertValid(extension)
                    extensions += 1
    if not caches or caches != extensions:
        raise ValueError("Expected matching drawing caches and extension elements")
    print(f"Validated {count} diagram parts, including {caches} drawing caches "
          f"and {extensions} extension elements.")


if __name__ == "__main__":
    main()
