// ECMA-376 DiagramML data model (CT_DataModel, CT_Pt and CT_Cxn).
// The document point is separate from the user-visible forest.
import type { SmartArtModel, SmartArtLayout } from "./smartArtModel.js";

export const DIAGRAM_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/diagram";
export const DRAWING_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/main";
export const OASIS_LAYOUT_PREFIX = "urn:oasis-editor:smartart:";
export const SMARTART_STYLE_ID = "urn:oasis-editor:smartart:style";
export const SMARTART_COLORS_ID = "urn:oasis-editor:smartart:colors";

export function diagramXml(
  root: string,
  attributes: string,
  body: string,
): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><dgm:${root} xmlns:dgm="${DIAGRAM_NS}" xmlns:a="${DRAWING_NS}"${attributes}>${body}</dgm:${root}>`;
}

function textXml(text: string): string {
  // XML 1.0 disallows most C0 control characters.
  return Array.from(text)
    .filter((character) => {
      const code = character.codePointAt(0)!;
      return (
        code === 9 ||
        code === 10 ||
        code === 13 ||
        (code >= 0x20 && code <= 0xd7ff) ||
        (code >= 0xe000 && code <= 0xfffd) ||
        (code >= 0x10000 && code <= 0x10ffff)
      );
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function diagramLayoutId(layout: SmartArtLayout): string {
  if (
    ![
      "orgChart",
      "process",
      "cycle",
      "list",
      "hierarchy",
      "relationship",
      "matrix",
      "pyramid",
      "unknown",
    ].includes(layout)
  ) {
    throw new Error("Unsupported SmartArt layout");
  }
  return OASIS_LAYOUT_PREFIX + layout;
}

/**
 * Convert editor IDs (which may be arbitrary strings) to valid numeric
 * ST_ModelId values. The root and edges get distinct identifiers as well.
 * Reject inconsistent trees instead of silently producing a broken package.
 */
export function serializeDiagramData(model: SmartArtModel): string {
  if (model.nodes.size > 1000) throw new Error("SmartArt node limit exceeded");
  const ids = new Map<string, number>();
  let next = 1;
  for (const id of model.nodes.keys()) ids.set(id, next++);
  const visited = new Set<string>();
  const edges: string[] = [];
  const points = [
    `<dgm:pt modelId="0" type="doc"><dgm:prSet loTypeId="${diagramLayoutId(model.layout)}" qsTypeId="${SMARTART_STYLE_ID}" csTypeId="${SMARTART_COLORS_ID}"/></dgm:pt>`,
  ];
  function visit(id: string, parent: string | undefined, order: number): void {
    const node = model.nodes.get(id);
    const target = ids.get(id);
    if (
      !node ||
      target === undefined ||
      node.id !== id ||
      visited.has(id) ||
      node.parentId !== parent
    )
      throw new Error("Invalid SmartArt tree");
    visited.add(id);
    const source = parent === undefined ? 0 : ids.get(parent);
    const text =
      node.text === undefined
        ? ""
        : node.text
            .split(/\r\n|\r|\n/)
            .map(
              (line): string =>
                `<a:p><a:r><a:t>${textXml(line)}</a:t></a:r></a:p>`,
            )
            .join("");
    points.push(
      `<dgm:pt modelId="${target}" type="node">${node.isPlaceholder ? '<dgm:prSet phldr="1"/>' : ""}<dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/>${text || "<a:p/>"}</dgm:t></dgm:pt>`,
    );
    edges.push(
      `<dgm:cxn modelId="${next++}" type="parOf" srcId="${source}" destId="${target}" srcOrd="${order}" destOrd="0"/>`,
    );
    node.children.forEach((child, index) => visit(child, id, index));
  }
  model.roots.forEach((root, index) => visit(root, undefined, index));
  if (visited.size !== model.nodes.size)
    throw new Error("Disconnected SmartArt tree");
  return diagramXml(
    "dataModel",
    "",
    `<dgm:ptLst>${points.join("")}</dgm:ptLst><dgm:cxnLst>${edges.join("")}</dgm:cxnLst><dgm:bg/><dgm:whole/>`,
  );
}
