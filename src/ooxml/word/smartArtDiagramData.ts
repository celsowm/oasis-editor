// ECMA-376 DiagramML data model (CT_DataModel, CT_Pt and CT_Cxn).
// The document point is separate from the user-visible forest.
import type {
  SmartArtModel,
  SmartArtLayout,
  SmartArtPalette,
} from "./smartArtTypes.js";
import { isSmartArtPalette } from "./smartArtPalette.js";
import type { SmartArtScene } from "./smartArtSceneGeometry.js";

export const DIAGRAM_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/diagram";
export const DRAWING_NS =
  "http://schemas.openxmlformats.org/drawingml/2006/main";
export const DIAGRAM_DRAWING_NS =
  "http://schemas.microsoft.com/office/drawing/2008/diagram";
export const DIAGRAM_DRAWING_REL =
  "http://schemas.microsoft.com/office/2007/relationships/diagramDrawing";
export const DIAGRAM_DRAWING_CONTENT =
  "application/vnd.ms-office.drawingml.diagramDrawing+xml";
export const OASIS_LAYOUT_PREFIX = "urn:oasis-editor:smartart:";
export const SMARTART_STYLE_ID = "urn:oasis-editor:smartart:style";
export const SMARTART_COLORS_ID = "urn:oasis-editor:smartart:colors";

export function diagramColorId(palette?: SmartArtPalette): string {
  if (palette === undefined || palette === "blue") return SMARTART_COLORS_ID;
  if (!isSmartArtPalette(palette)) throw Error("Unsupported SmartArt palette");
  return SMARTART_COLORS_ID + ":" + palette;
}

/** Only explicit Oasis IDs are recognized; foreign schemes stay source-backed. */
export function parseDiagramPalette(
  id: string | undefined,
): SmartArtPalette | undefined {
  if (!id?.startsWith(SMARTART_COLORS_ID + ":")) return undefined;
  const palette = id.slice(SMARTART_COLORS_ID.length + 1);
  return palette !== "blue" && isSmartArtPalette(palette) ? palette : undefined;
}

export function diagramXml(
  root: string,
  attributes: string,
  body: string,
): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><dgm:${root} xmlns:dgm="${DIAGRAM_NS}" xmlns:a="${DRAWING_NS}"${attributes}>${body}</dgm:${root}>`;
}

export function diagramTextXml(text: string): string {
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
  return serializeData(model).xml;
}

export interface SmartArtPresentationData {
  xml: string;
  nodeIds: ReadonlyMap<string, number>;
  connectorIds: readonly number[];
}

/** Persist a presentation point for each cached shape and an explicit
 * transition association for each cached connector. Legacy data-only
 * serialization remains available for source recognition and other stories. */
export function serializeDiagramDataWithPresentation(
  model: SmartArtModel,
  scene: SmartArtScene,
  relationshipId: string,
): SmartArtPresentationData {
  if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(relationshipId))
    throw Error("Invalid diagram drawing relationship ID");
  return serializeData(model, { scene, relationshipId });
}

function serializeData(
  model: SmartArtModel,
  cache?: { scene: SmartArtScene; relationshipId: string },
): SmartArtPresentationData {
  if (model.nodes.size > 1000) throw new Error("SmartArt node limit exceeded");
  const ids = new Map<string, number>();
  let next = 1;
  if (cache) {
    // Canonical DFS: rebuilding from parsed data must not depend on Map
    // insertion order, especially after promotion/reparenting.
    const assign = (id: string): void => {
      if (ids.has(id) || !model.nodes.has(id))
        throw Error("Invalid SmartArt tree");
      ids.set(id, next++);
      model.nodes.get(id)!.children.forEach(assign);
    };
    model.roots.forEach(assign);
    if (ids.size !== model.nodes.size)
      throw Error("Disconnected SmartArt tree");
  } else for (const id of model.nodes.keys()) ids.set(id, next++);
  const visited = new Set<string>();
  const transitions = new Map<string, { parTrans: number; sibTrans: number }>();
  const presentationNodes = new Map<string, number>();
  const presentationConnectors: number[] = [];
  const edges: string[] = [];
  const points = [
    `<dgm:pt modelId="0" type="doc"><dgm:prSet loTypeId="${diagramLayoutId(model.layout)}" qsTypeId="${SMARTART_STYLE_ID}" csTypeId="${diagramColorId(model.palette)}"/></dgm:pt>`,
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
      node.text === undefined || (cache && node.text === "")
        ? ""
        : node.text
            .split(/\r\n|\r|\n/)
            .map(
              (line): string =>
                `<a:p><a:r><a:t>${diagramTextXml(line)}</a:t></a:r></a:p>`,
            )
            .join("");
    points.push(
      `<dgm:pt modelId="${target}" type="node">${node.isPlaceholder ? '<dgm:prSet phldr="1"/>' : ""}<dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/>${text || "<a:p/>"}</dgm:t></dgm:pt>`,
    );
    const edgeId = next++;
    let transitionAttributes = "";
    if (cache) {
      const parTrans = next++,
        sibTrans = next++;
      transitions.set(id, { parTrans, sibTrans });
      points.push(
        `<dgm:pt modelId="${parTrans}" type="parTrans" cxnId="${edgeId}"/>`,
        `<dgm:pt modelId="${sibTrans}" type="sibTrans" cxnId="${edgeId}"/>`,
      );
      transitionAttributes = ` parTransId="${parTrans}" sibTransId="${sibTrans}"`;
    }
    edges.push(
      `<dgm:cxn modelId="${edgeId}" type="parOf" srcId="${source}" destId="${target}" srcOrd="${order}" destOrd="0"${transitionAttributes}/>`,
    );
    node.children.forEach((child, index) => visit(child, id, index));
  }
  model.roots.forEach((root, index) => visit(root, undefined, index));
  if (visited.size !== model.nodes.size)
    throw new Error("Disconnected SmartArt tree");
  let extension = "";
  if (cache) {
    const layoutId = diagramLayoutId(model.layout);
    const presentationRoot = next++;
    const presentationPoint = (
      id: number,
      associated: number,
      name: string,
      style = "",
    ): void => {
      points.push(
        `<dgm:pt modelId="${id}" type="pres"><dgm:prSet presAssocID="${associated}" presName="${name}"${style}/></dgm:pt>`,
      );
      edges.push(
        `<dgm:cxn modelId="${next++}" type="presOf" srcId="${associated}" destId="${id}" srcOrd="0" destOrd="0" presId="${layoutId}"/>`,
      );
    };
    presentationPoint(presentationRoot, 0, "diagram");
    let presentationOrder = 0;
    const parentPresentation = (id: number): void => {
      edges.push(
        `<dgm:cxn modelId="${next++}" type="presParOf" srcId="${presentationRoot}" destId="${id}" srcOrd="${presentationOrder++}" destOrd="0" presId="${layoutId}"/>`,
      );
    };
    // Use the same deterministic paint order as the drawing cache.
    for (const connector of cache.scene.connectors) {
      const associated = transitions.get(connector.targetId)?.[
        connector.transition
      ];
      if (associated === undefined) throw Error("Missing connector transition");
      const id = next++;
      presentationPoint(id, associated, connector.transition);
      parentPresentation(id);
      presentationConnectors.push(id);
    }
    for (const [index, node] of cache.scene.nodes.entries()) {
      const logicalId = ids.get(node.id);
      if (logicalId === undefined || presentationNodes.has(node.id))
        throw Error("Invalid presentation node");
      const id = next++;
      presentationPoint(
        id,
        logicalId,
        "node",
        ` presStyleLbl="node" presStyleIdx="${index}" presStyleCnt="${cache.scene.nodes.length}"`,
      );
      parentPresentation(id);
      presentationNodes.set(node.id, id);
    }
    if (presentationNodes.size !== model.nodes.size)
      throw Error("Incomplete presentation model");
    extension = `<dgm:extLst><a:ext uri="${DIAGRAM_DRAWING_NS}"><dsp:dataModelExt xmlns:dsp="${DIAGRAM_DRAWING_NS}" relId="${cache.relationshipId}" minVer="${DIAGRAM_NS}"/></a:ext></dgm:extLst>`;
  }
  return {
    xml: diagramXml(
      "dataModel",
      "",
      `<dgm:ptLst>${points.join("")}</dgm:ptLst><dgm:cxnLst>${edges.join("")}</dgm:cxnLst><dgm:bg/><dgm:whole/>${extension}`,
    ),
    nodeIds: presentationNodes,
    connectorIds: presentationConnectors,
  };
}
