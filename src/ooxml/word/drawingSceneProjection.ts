/**
 * OX-020 slice B — progressive typed projection of DrawingML scene objects.
 *
 * The projection is deliberately narrow and preservation-first: it reads the
 * subset of DrawingML whose semantics are unambiguous (transforms, preset
 * geometry, solid fill/outline, picture blip/crop, group nesting, connector
 * presence, text-box body properties). Anything else becomes `opaque` with its
 * source kept by the caller. No visual fidelity is claimed here; that requires
 * oracle measurements (WordCraft or licensed Word).
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import {
  DRAWING_NS,
  PICTURE_NS,
  WORD_NS,
  WPS_NS,
} from "./drawingSceneInventory.js";

const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = DRAWING_NS;
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export interface SceneTransform {
  offsetX: number;
  offsetY: number;
  extentX: number;
  extentY: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
}

export interface SceneCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface SceneBase {
  id: string;
  transform: SceneTransform;
  /** Expanded-name signature of the source element. */
  signature: string;
}

export type DrawingSceneNode =
  | (SceneBase & {
      kind: "image";
      relationshipId?: string;
      crop?: SceneCrop;
      presetGeometry?: string;
    })
  | (SceneBase & {
      kind: "shape";
      presetGeometry?: string;
      fill?: string;
      outline?: { width: number; color?: string };
      text?: string;
    })
  | (SceneBase & {
      kind: "textBox";
      text: string;
      bodyProperties?: { wrap?: string; anchor?: string; vertical?: string };
      fill?: string;
      outline?: { width: number; color?: string };
    })
  | (SceneBase & { kind: "group"; children: DrawingSceneNode[] })
  | (SceneBase & { kind: "connector"; presetGeometry?: string })
  | (SceneBase & { kind: "opaque"; reason: string });

const children = (element: XmlElement): XmlElement[] =>
  Array.from(element.childNodes).filter(
    (node): node is XmlElement => node.nodeType === 1,
  );

function first(
  element: XmlElement | undefined,
  namespace: string,
  localName: string,
): XmlElement | undefined {
  return element?.getElementsByTagNameNS(namespace, localName)[0];
}

function num(element: XmlElement | undefined, name: string): number {
  if (!element) return 0;
  const value = element.getAttribute(name);
  return value && Number.isFinite(Number(value)) ? Number(value) : 0;
}

function bool(element: XmlElement | undefined, name: string): boolean {
  return element?.getAttribute(name) === "1";
}

function signature(element: XmlElement): string {
  const attributes = Array.from(element.attributes)
    .filter((attribute) => attribute.prefix !== "xmlns")
    .map((attribute) =>
      [attribute.namespaceURI ?? "", attribute.localName, attribute.value].join(
        "|",
      ),
    )
    .sort();
  return JSON.stringify([
    element.namespaceURI ?? "",
    element.localName,
    attributes,
    children(element).map(signature),
  ]);
}

function transformOf(element: XmlElement): SceneTransform {
  const frame =
    first(element, WP, "extent") ??
    first(element, A, "ext") ??
    first(element, A, "xfrm");
  const offset = first(element, A, "off");
  const xfrm = first(element, A, "xfrm");
  return {
    offsetX: num(offset, "x"),
    offsetY: num(offset, "y"),
    extentX: num(frame, "cx"),
    extentY: num(frame, "cy"),
    rotation: num(xfrm, "rot"),
    flipH: bool(xfrm, "flipH"),
    flipV: bool(xfrm, "flipV"),
  };
}

function colorOf(element: XmlElement | undefined): string | undefined {
  const srgb = first(element, A, "srgbClr");
  return srgb?.getAttribute("val") ?? undefined;
}

function fillOf(element: XmlElement | undefined): string | undefined {
  const fill = first(element, A, "solidFill");
  return fill ? colorOf(fill) : undefined;
}

function outlineOf(
  element: XmlElement | undefined,
): { width: number; color?: string } | undefined {
  const line = first(element, A, "ln");
  if (!line) return undefined;
  const width = num(line, "w");
  return { width, ...(colorOf(line) ? { color: colorOf(line) } : {}) };
}

function cropOf(element: XmlElement | undefined): SceneCrop | undefined {
  const rect = first(element, A, "srcRect");
  if (!rect) return undefined;
  return {
    left: num(rect, "l"),
    top: num(rect, "t"),
    right: num(rect, "r"),
    bottom: num(rect, "b"),
  };
}

function projectNode(
  element: XmlElement,
  id: string,
  frame?: SceneTransform,
): DrawingSceneNode {
  const own = transformOf(element);
  const base: SceneBase = {
    id,
    transform: frame
      ? {
          ...own,
          extentX: own.extentX || frame.extentX,
          extentY: own.extentY || frame.extentY,
        }
      : own,
    signature: signature(element),
  };
  const local = element.localName ?? "";
  if (element.namespaceURI === PICTURE_NS && local === "pic") {
    return {
      ...base,
      kind: "image",
      ...(first(element, A, "blip")?.getAttributeNS(R, "embed")
        ? {
            relationshipId:
              first(element, A, "blip")!.getAttributeNS(R, "embed") ??
              undefined,
          }
        : {}),
      ...(cropOf(element) ? { crop: cropOf(element)! } : {}),
      ...(first(element, A, "prstGeom")?.getAttribute("prst")
        ? {
            presetGeometry: first(element, A, "prstGeom")!.getAttribute(
              "prst",
            )!,
          }
        : {}),
    };
  }
  if (element.namespaceURI === A && local === "grpSp") {
    const nested: DrawingSceneNode[] = [];
    for (const child of children(element)) {
      const childLocal = child.localName ?? "";
      if (
        child.namespaceURI === A &&
        ["pic", "sp", "cxnSp", "grpSp"].includes(childLocal)
      ) {
        nested.push(projectNode(child, `${id}:${nested.length}`, frame));
      } else if (child.namespaceURI === PICTURE_NS && childLocal === "pic") {
        nested.push(projectNode(child, `${id}:${nested.length}`, frame));
      }
    }
    return { ...base, kind: "group", children: nested };
  }
  if (element.namespaceURI === A && local === "cxnSp") {
    return {
      ...base,
      kind: "connector",
      ...(first(element, A, "prstGeom")?.getAttribute("prst")
        ? {
            presetGeometry: first(element, A, "prstGeom")!.getAttribute(
              "prst",
            )!,
          }
        : {}),
    };
  }
  const shapeProperties =
    first(element, A, "spPr") ??
    (element.namespaceURI === A ? element : undefined);
  const text = first(element, WORD_NS, "txbxContent")?.textContent?.trim();
  if (text || first(element, WPS_NS, "wsp")) {
    const body = first(element, WPS_NS, "bodyPr");
    return {
      ...base,
      kind: "textBox",
      text: text ?? "",
      ...(body
        ? {
            bodyProperties: {
              ...(body.getAttribute("wrap")
                ? { wrap: body.getAttribute("wrap")! }
                : {}),
              ...(body.getAttribute("anchor")
                ? { anchor: body.getAttribute("anchor")! }
                : {}),
              ...(body.getAttribute("vert")
                ? { vertical: body.getAttribute("vert")! }
                : {}),
            },
          }
        : {}),
      ...(fillOf(shapeProperties) ? { fill: fillOf(shapeProperties)! } : {}),
      ...(outlineOf(shapeProperties)
        ? { outline: outlineOf(shapeProperties)! }
        : {}),
    };
  }
  if (element.namespaceURI === A && local === "sp") {
    return {
      ...base,
      kind: "shape",
      ...(first(element, A, "prstGeom")?.getAttribute("prst")
        ? {
            presetGeometry: first(element, A, "prstGeom")!.getAttribute(
              "prst",
            )!,
          }
        : {}),
      ...(fillOf(shapeProperties) ? { fill: fillOf(shapeProperties)! } : {}),
      ...(outlineOf(shapeProperties)
        ? { outline: outlineOf(shapeProperties)! }
        : {}),
    };
  }
  return { ...base, kind: "opaque", reason: `unsupported ${local}` };
}

/**
 * Project a full Word story's DrawingML objects into typed scene nodes.
 * Malformed XML yields no nodes; unsupported payloads become `opaque`.
 */
export function projectDrawingScene(storyXml: string): DrawingSceneNode[] {
  let document: ReturnType<DOMParser["parseFromString"]>;
  try {
    document = new DOMParser().parseFromString(storyXml, "application/xml");
  } catch {
    return [];
  }
  if (document.getElementsByTagName("parsererror").length > 0) return [];
  const results: DrawingSceneNode[] = [];
  for (const drawing of Array.from(
    document.getElementsByTagNameNS(WORD_NS, "drawing"),
  )) {
    const graphicData = first(drawing, A, "graphicData");
    const uri = graphicData?.getAttribute("uri") ?? "";
    if (/chart|diagram|ink/i.test(uri)) {
      results.push({
        id: `scene:${results.length}`,
        kind: "opaque",
        transform: transformOf(drawing),
        signature: signature(drawing),
        reason: `unsupported graphicData ${uri}`,
      });
      continue;
    }
    const candidates: XmlElement[] = [];
    for (const [namespace, name] of [
      [A, "grpSp"],
      [A, "cxnSp"],
      [A, "sp"],
      [PICTURE_NS, "pic"],
      [WPS_NS, "wsp"],
    ] as const) {
      candidates.push(
        ...Array.from(drawing.getElementsByTagNameNS(namespace, name)),
      );
    }
    if (candidates.length === 0) {
      results.push({
        id: `scene:${results.length}`,
        kind: "opaque",
        transform: transformOf(drawing),
        signature: signature(drawing),
        reason: "no recognized scene node",
      });
      continue;
    }
    results.push(
      projectNode(
        candidates[0]!,
        `scene:${results.length}`,
        transformOf(drawing),
      ),
    );
  }
  return results;
}
