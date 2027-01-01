import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorShapeGroup,
  EditorShapeGroupChild,
  EditorTextBoxData,
  EditorTextBoxShape,
} from "@/core/model.js";
import {
  findVmlFreeform,
  findVmlGroup,
  findVmlSimpleShape,
} from "@/ooxml/word/vmlShape.js";
import { parseVmlPath } from "@/ooxml/word/vmlFreeform.js";
import { vmlOfficeAttribute } from "@/ooxml/word/vmlHorizontalRule.js";
import {
  parseVmlStyle,
  vmlFloatingLayout,
  vmlShapeFill,
  vmlShapeStroke,
} from "./vmlStyle.js";

const VML_NS = "urn:schemas-microsoft-com:vml";
const DEFAULT_SHAPE_SIZE_PX = 300;

const SHAPE_PRESETS: Record<string, string> = {
  rect: "rect",
  oval: "ellipse",
  roundrect: "roundRect",
};

/**
 * Parse a simple legacy VML shape (`v:rect`, `v:oval`, `v:roundrect`) into an
 * editable shape run with no text content. Canonical DOCX export serializes it
 * as DrawingML; source-backed export may keep the original VML when editable
 * content is unchanged.
 */
export function parseVmlShape(
  pictElement: XmlElement,
): EditorTextBoxData | undefined {
  const shapeElement = findVmlSimpleShape(pictElement);
  if (!shapeElement) {
    // Not a simple preset shape; try freeform or group.
    const freeform = parseVmlFreeform(pictElement);
    if (freeform) return freeform;
    const group = parseVmlGroup(pictElement);
    if (group) return group;
    return undefined;
  }
  const style = parseVmlStyle(shapeElement.getAttribute("style"));
  const floating = vmlFloatingLayout(style);

  const shape: EditorTextBoxShape = {
    preset: SHAPE_PRESETS[shapeElement.localName ?? ""] ?? "rect",
  };
  const fill = vmlShapeFill(shapeElement);
  if (fill) shape.fill = fill;
  const stroke = vmlShapeStroke(shapeElement);
  if (stroke) {
    if (stroke.color) shape.borderColor = stroke.color;
    if (stroke.widthPt !== undefined) shape.borderWidthPt = stroke.widthPt;
    if (stroke.dash && stroke.dash !== "solid") shape.borderDash = stroke.dash;
  }

  const name =
    shapeElement.getAttribute("id") ??
    vmlOfficeAttribute(shapeElement, "spid") ??
    undefined;
  const alt = shapeElement.getAttribute("alt") ?? undefined;
  return {
    width: style.width ?? DEFAULT_SHAPE_SIZE_PX,
    height: style.height ?? DEFAULT_SHAPE_SIZE_PX,
    blocks: [],
    shape,
    ...(floating ? { floating } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
  };
}

/**
 * Parse a legacy VML freeform (`v:shape` with a `path` attribute or `v:path`
 * child) into an editable shape run with custom geometry.
 */
export function parseVmlFreeform(
  pictElement: XmlElement,
): EditorTextBoxData | undefined {
  const shapeElement = findVmlFreeform(pictElement);
  if (!shapeElement) return undefined;

  const style = parseVmlStyle(shapeElement.getAttribute("style"));
  const floating = vmlFloatingLayout(style);

  const path = shapeElement.getAttribute("path") ?? "";
  const coordsize = shapeElement.getAttribute("coordsize") ?? undefined;
  const coordorigin = shapeElement.getAttribute("coordorigin") ?? undefined;
  const result = parseVmlPath(
    path,
    coordsize,
    coordorigin,
    style.width ?? DEFAULT_SHAPE_SIZE_PX,
    style.height ?? DEFAULT_SHAPE_SIZE_PX,
  );
  if (!result) return undefined;

  const shape: EditorTextBoxShape = {};
  const fillColor = vmlShapeFill(shapeElement);
  if (fillColor && !result.noFill) shape.fill = fillColor;
  const stroke = vmlShapeStroke(shapeElement);
  if (stroke && !result.noStroke) {
    if (stroke.color) shape.borderColor = stroke.color;
    if (stroke.widthPt !== undefined) shape.borderWidthPt = stroke.widthPt;
    if (stroke.dash && stroke.dash !== "solid") shape.borderDash = stroke.dash;
  }
  shape.freeform = result.freeform;

  const name =
    shapeElement.getAttribute("id") ??
    vmlOfficeAttribute(shapeElement, "spid") ??
    undefined;
  const alt = shapeElement.getAttribute("alt") ?? undefined;
  return {
    width: style.width ?? DEFAULT_SHAPE_SIZE_PX,
    height: style.height ?? DEFAULT_SHAPE_SIZE_PX,
    blocks: [],
    shape,
    ...(floating ? { floating } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
  };
}

/**
 * Parse a legacy VML group (`v:group`) into an editable wordprocessing group.
 * Child shapes are mapped from the group's `coordsize`/`coordorigin` space
 * onto the group's own box. Nested groups are flattened into the parent.
 */
export function parseVmlGroup(
  pictElement: XmlElement,
): EditorTextBoxData | undefined {
  const groupElement = findVmlGroup(pictElement);
  if (!groupElement) return undefined;

  const style = parseVmlStyle(groupElement.getAttribute("style"));
  const groupWidth = Math.max(1, style.width ?? DEFAULT_SHAPE_SIZE_PX);
  const groupHeight = Math.max(1, style.height ?? DEFAULT_SHAPE_SIZE_PX);

  const coordsizeRaw = groupElement.getAttribute("coordsize") ?? "";
  const coordoriginRaw = groupElement.getAttribute("coordorigin") ?? "0,0";

  const coordSize = parseCoordPair(coordsizeRaw, groupWidth, groupHeight);
  const coordOrigin = parseCoordPair(coordoriginRaw, 0, 0);

  const scaleX = groupWidth / coordSize.x;
  const scaleY = groupHeight / coordSize.y;

  const children: EditorShapeGroupChild[] = [];
  const MAX_CHILDREN = 256;
  collectGroupChildren(
    groupElement,
    { x: 0, y: 0, sx: scaleX, sy: scaleY },
    coordOrigin,
    children,
    MAX_CHILDREN,
    0,
  );

  if (children.length === 0) return undefined;

  const group: EditorShapeGroup = {
    childOffsetX: 0,
    childOffsetY: 0,
    childExtentX: groupWidth,
    childExtentY: groupHeight,
    children,
  };

  const floating = vmlFloatingLayout(style);
  const name =
    groupElement.getAttribute("id") ??
    vmlOfficeAttribute(groupElement, "spid") ??
    undefined;
  const alt = groupElement.getAttribute("alt") ?? undefined;
  return {
    width: groupWidth,
    height: groupHeight,
    blocks: [],
    group,
    ...(floating ? { floating } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
  };
}

/** Parse a "x,y" or "x" coordinate pair, applying fallback for missing values. */
function parseCoordPair(
  raw: string,
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number } {
  const parts = raw.split(",");
  const x = parts[0] ? Number.parseFloat(parts[0]!) : fallbackX;
  const y = parts[1] ? Number.parseFloat(parts[1]!) : fallbackY;
  return {
    x: Number.isFinite(x) ? x : fallbackX,
    y: Number.isFinite(y) ? y : fallbackY,
  };
}

/**
 * Recursively collect drawable children from a VML group, mapping their
 * positions from the group's coordinate space onto the group's box.
 * Nested groups are flattened into the parent's child list.
 */
function collectGroupChildren(
  group: XmlElement,
  transform: { x: number; y: number; sx: number; sy: number },
  groupOrigin: { x: number; y: number },
  out: EditorShapeGroupChild[],
  maxChildren: number,
  depth: number,
): void {
  const MAX_DEPTH = 16;
  if (depth >= MAX_DEPTH || out.length >= maxChildren) return;

  const { x: x0, y: y0, sx, sy } = transform;

  const directChildren: XmlElement[] = [];
  for (let index = 0; index < group.childNodes.length; index += 1) {
    const node = group.childNodes[index];
    if (node?.nodeType === node.ELEMENT_NODE) {
      directChildren.push(node as XmlElement);
    }
  }

  for (const child of directChildren) {
    if (out.length >= maxChildren) break;
    if (child.namespaceURI !== VML_NS || child.localName === "shapetype") {
      continue;
    }

    const childStyle = parseVmlStyle(child.getAttribute("style"));
    const left = childStyle.marginLeftPx ?? 0;
    const top = childStyle.marginTopPx ?? 0;
    const childW = Math.max(1, childStyle.width ?? 0);
    const childH = Math.max(1, childStyle.height ?? 0);

    if (child.localName === "group") {
      // Nested group: its members' space maps onto its own box.
      const childCoordsizeRaw = child.getAttribute("coordsize") ?? "";
      const childCoordoriginRaw = child.getAttribute("coordorigin") ?? "0,0";
      const childCoordSize = parseCoordPair(childCoordsizeRaw, childW, childH);
      const childCoordOrigin = parseCoordPair(childCoordoriginRaw, 0, 0);
      const childSx = childW / childCoordSize.x;
      const childSy = childH / childCoordSize.y;
      // Transform: outer = x0 + ((childPos - childCoordOrigin) * childScale) * parentScale
      const nx = x0 + (left - childCoordOrigin.x) * childSx * sx;
      const ny = y0 + (top - childCoordOrigin.y) * childSy * sy;
      collectGroupChildren(
        child,
        { x: nx, y: ny, sx: sx * childSx, sy: sy * childSy },
        groupOrigin,
        out,
        maxChildren,
        depth + 1,
      );
      continue;
    }

    // Simple shape or freeform: parse and place in the group's space.
    const childData = parseSingleVmlShape(child);
    if (!childData) continue;

    // Map child position from group coordinate space onto the group's box.
    const childX = x0 + (left - groupOrigin.x) * sx;
    const childY = y0 + (top - groupOrigin.y) * sy;

    out.push({
      offsetX: childX,
      offsetY: childY,
      data: childData,
    });
  }
}

/** Parse a single VML shape element (simple shape or freeform) into
 * `EditorTextBoxData`, without the `w:pict` wrapper. */
function parseSingleVmlShape(
  shapeElement: XmlElement,
): EditorTextBoxData | undefined {
  // Try simple shape first.
  const simple = parseSimpleVmlShape(shapeElement);
  if (simple) return simple;

  // Try freeform.
  const pathAttr = shapeElement.getAttribute("path") ?? "";
  const pathChild = hasDirectVmlChild(shapeElement, "path");
  if (pathAttr || pathChild) {
    const style = parseVmlStyle(shapeElement.getAttribute("style"));
    const widthPx = Math.max(1, style.width ?? DEFAULT_SHAPE_SIZE_PX);
    const heightPx = Math.max(1, style.height ?? DEFAULT_SHAPE_SIZE_PX);
    const result = parseVmlPath(
      pathAttr,
      shapeElement.getAttribute("coordsize") ?? undefined,
      shapeElement.getAttribute("coordorigin") ?? undefined,
      widthPx,
      heightPx,
    );
    if (!result) return undefined;

    const shape: EditorTextBoxShape = {};
    const fillColor = vmlShapeFill(shapeElement);
    if (fillColor && !result.noFill) shape.fill = fillColor;
    const stroke = vmlShapeStroke(shapeElement);
    if (stroke && !result.noStroke) {
      if (stroke.color) shape.borderColor = stroke.color;
      if (stroke.widthPt !== undefined) shape.borderWidthPt = stroke.widthPt;
      if (stroke.dash && stroke.dash !== "solid")
        shape.borderDash = stroke.dash;
    }
    shape.freeform = result.freeform;

    const name = shapeElement.getAttribute("id") ?? undefined;
    const alt = shapeElement.getAttribute("alt") ?? undefined;
    return {
      width: widthPx,
      height: heightPx,
      blocks: [],
      shape,
      ...(style.rotationDeg !== undefined
        ? { rotation: style.rotationDeg }
        : {}),
      ...(name ? { name } : {}),
      ...(alt ? { alt } : {}),
    };
  }

  return undefined;
}

/** Parse a simple VML shape element directly (not wrapped in `w:pict`). */
function parseSimpleVmlShape(
  shapeElement: XmlElement,
): EditorTextBoxData | undefined {
  const localName = shapeElement.localName;
  if (!localName || !["rect", "oval", "roundrect"].includes(localName)) {
    return undefined;
  }

  const style = parseVmlStyle(shapeElement.getAttribute("style"));
  const floating = vmlFloatingLayout(style);

  const shape: EditorTextBoxShape = {
    preset: SHAPE_PRESETS[localName] ?? "rect",
  };
  const fill = vmlShapeFill(shapeElement);
  if (fill) shape.fill = fill;
  const stroke = vmlShapeStroke(shapeElement);
  if (stroke) {
    if (stroke.color) shape.borderColor = stroke.color;
    if (stroke.widthPt !== undefined) shape.borderWidthPt = stroke.widthPt;
    if (stroke.dash && stroke.dash !== "solid") shape.borderDash = stroke.dash;
  }

  const name = shapeElement.getAttribute("id") ?? undefined;
  const alt = shapeElement.getAttribute("alt") ?? undefined;
  return {
    width: style.width ?? DEFAULT_SHAPE_SIZE_PX,
    height: style.height ?? DEFAULT_SHAPE_SIZE_PX,
    blocks: [],
    shape,
    ...(floating ? { floating } : {}),
    ...(style.rotationDeg !== undefined ? { rotation: style.rotationDeg } : {}),
    ...(name ? { name } : {}),
    ...(alt ? { alt } : {}),
  };
}

function hasDirectVmlChild(element: XmlElement, localName: string): boolean {
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const node = element.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).namespaceURI === VML_NS &&
      (node as XmlElement).localName === localName
    ) {
      return true;
    }
  }
  return false;
}
