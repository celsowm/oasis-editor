import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorTextBoxData, EditorTextBoxShape } from "@/core/model.js";
import { findVmlSimpleShape } from "@/ooxml/word/vmlShape.js";
import { vmlOfficeAttribute } from "@/ooxml/word/vmlHorizontalRule.js";
import {
  parseVmlStyle,
  vmlFloatingLayout,
  vmlShapeFill,
  vmlShapeStroke,
} from "./vmlStyle.js";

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
  if (!shapeElement) return undefined;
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
