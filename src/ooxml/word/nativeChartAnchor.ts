import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorDocxOpaqueObject,
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import type { ChartWrap, NativeChartAnchorPlacement } from "@/core/model.js";
export type { ChartWrap, NativeChartAnchorPlacement } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { projectOpaqueRunElement } from "./opaqueObjects.js";
import {
  resolveNativeChart,
  resolveNativeChartRun,
} from "./nativeChartSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const XMLNS = "http://www.w3.org/2000/xmlns/";

export interface NativeChartAnchorPlan {
  original: Pick<EditorDocxOpaqueObject, "ownerPath" | "ordinal" | "signature">;
  anchoredRun: EditorOpaqueRunData;
  placement: NativeChartAnchorPlacement;
  chartPath: string;
  workbookPath?: string;
}

type AnchorResult =
  | { kind: "planned"; plan: NativeChartAnchorPlan }
  | { kind: "unsupported"; reason: string };

function fail(reason: string): never {
  throw Error(reason);
}

function children(root: XmlElement): XmlElement[] {
  return Array.from(root.childNodes).filter(
    (n): n is XmlElement => n.nodeType === 1,
  );
}

function direct(root: XmlElement, ns: string, local: string): XmlElement[] {
  return children(root).filter(
    (n) => n.namespaceURI === ns && n.localName === local,
  );
}

function one(root: XmlElement, ns: string, local: string): XmlElement {
  const matches = direct(root, ns, local);
  if (matches.length !== 1) fail("ambiguous-" + local);
  return matches[0]!;
}

function parse(run: EditorOpaqueRunData): XmlElement {
  if (
    run.objectKind !== "chart" ||
    run.fragmentXml.length > 4_000_000 ||
    /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(run.fragmentXml)
  )
    fail("unsafe-chart-fragment");
  const root = new DOMParser({
    onError: (): never => fail("malformed-chart-fragment"),
  }).parseFromString(run.fragmentXml, "application/xml").documentElement;
  if (!root || root.namespaceURI !== W || root.localName !== "drawing")
    fail("unsupported-chart-wrapper");
  if (projectOpaqueRunElement(root)?.signature !== run.signature)
    fail("stale-chart-fragment");
  return root;
}

function integer(raw: string | null, min: number, max: number): number {
  if (raw === null || !/^[+-]?\d+$/.test(raw)) fail("invalid-anchor-number");
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    fail("invalid-anchor-number");
  return value;
}

function bool(raw: string | null): boolean {
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return fail("invalid-anchor-boolean");
}

function emu(px: number, unsigned = false): number {
  if (!Number.isFinite(px)) fail("invalid-anchor-offset");
  const value = Math.round(px * EMU_PER_PX);
  return integer(String(value), unsigned ? 0 : -2147483648, 2147483647);
}

/** Read the explicit-offset subset. No defaults for unsupported placement. */
export function readNativeChartAnchor(
  run: EditorOpaqueRunData,
): NativeChartAnchorPlacement | undefined {
  try {
    const root = parse(run);
    const anchor = one(root, WP, "anchor");
    if (children(root).length !== 1 || bool(anchor.getAttribute("simplePos")))
      return undefined;
    const h = one(anchor, WP, "positionH");
    const v = one(anchor, WP, "positionV");
    const horizontal = h.getAttribute("relativeFrom");
    const vertical = v.getAttribute("relativeFrom");
    if (
      horizontal !== "column" &&
      horizontal !== "page" &&
      horizontal !== "margin"
    )
      return undefined;
    if (
      vertical !== "paragraph" &&
      vertical !== "page" &&
      vertical !== "margin"
    )
      return undefined;
    if (children(h).length !== 1 || children(v).length !== 1) return undefined;
    const position = (
      el: XmlElement,
      allowedAlign: ReadonlySet<string>,
    ): { offset: number; align?: string } => {
      const child = children(el)[0]!;
      if (
        child.localName === "posOffset" &&
        child.namespaceURI === WP &&
        children(child).length === 0
      ) {
        return {
          offset: integer(child.textContent, -2147483648, 2147483647),
        };
      }
      if (
        child.localName === "align" &&
        child.namespaceURI === WP &&
        children(child).length === 0
      ) {
        const align = (child.textContent ?? "").trim();
        if (!allowedAlign.has(align)) return fail("invalid-anchor-align");
        return { offset: 0, align };
      }
      return fail("unsupported-anchor-position-child");
    };
    const horizontalPosition = position(
      h,
      new Set(["left", "center", "ctr", "right", "inside", "outside"]),
    );
    const verticalPosition = position(
      v,
      new Set(["top", "center", "ctr", "bottom", "inside", "outside"]),
    );
    const x = horizontalPosition.offset;
    const y = verticalPosition.offset;
    const wraps = children(anchor).filter(
      (el) => el.namespaceURI === WP && el.localName?.startsWith("wrap"),
    );
    if (wraps.length !== 1) return undefined;
    const behind = bool(anchor.getAttribute("behindDoc"));
    const w = wraps[0]!;
    let wrap: ChartWrap;
    if (w.localName === "wrapNone") wrap = behind ? "behind" : "front";
    else if (
      w.localName === "wrapSquare" &&
      w.getAttribute("wrapText") === "bothSides"
    )
      wrap = behind ? "behind" : "square";
    else if (w.localName === "wrapTopAndBottom")
      wrap = behind ? "behind" : "topAndBottom";
    else return undefined;
    // Wrap-level distance overrides and polygon geometry are intentionally
    // not approximated by the rectangular chart placement model.
    if (
      children(w).length ||
      Array.from(w.attributes).some(
        (attr) => attr.namespaceURI !== XMLNS && attr.localName !== "wrapText",
      )
    )
      return undefined;
    const distance = (name: string): number =>
      integer(anchor.getAttribute(name) ?? "0", 0, 2147483647) / EMU_PER_PX;
    return {
      horizontal,
      vertical,
      x: x / EMU_PER_PX,
      y: y / EMU_PER_PX,
      wrap,
      relativeHeight: integer(
        anchor.getAttribute("relativeHeight"),
        0,
        4294967295,
      ),
      distances: {
        top: distance("distT"),
        right: distance("distR"),
        bottom: distance("distB"),
        left: distance("distL"),
      },
      locked: bool(anchor.getAttribute("locked")),
      allowOverlap: bool(anchor.getAttribute("allowOverlap")),
      ...(horizontalPosition.align
        ? { alignH: horizontalPosition.align }
        : {}),
      ...(verticalPosition.align
        ? { alignV: verticalPosition.align }
        : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * E4a: convert a simple original inline chart container into an anchor.
 * Existing graphic content, drawing properties, extent and relationship IDs
 * are carried unchanged. No source mutation or authorization of export.
 * Coordinates are explicit offsets in the selected reference spaces, not
 * inferred absolute page coordinates. Rotation is intentionally unsupported.
 */
export function planNativeChartAnchor(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  placement: NativeChartAnchorPlacement,
): AnchorResult {
  try {
    if (!source) fail("missing-source");
    if (
      typeof placement.locked !== "boolean" ||
      typeof placement.allowOverlap !== "boolean"
    )
      fail("invalid-anchor-boolean");
    const resolved = resolveNativeChartRun(source, run);
    if (resolved.kind !== "projected") fail(resolved.reason);
    if (resolved.object.ownerPath !== source.mainDocumentPart)
      fail("unsupported-chart-owner");
    const root = parse(run);
    const inline = one(root, WP, "inline");
    if (children(root).length !== 1) fail("unsupported-chart-wrapper");
    const payload = children(inline);
    const sequence = payload
      .map((node) =>
        node.namespaceURI === WP
          ? node.localName
          : node.namespaceURI === A && node.localName === "graphic"
            ? "graphic"
            : "?",
      )
      .join(",");
    if (
      !/^extent,(?:effectExtent,)?docPr,(?:cNvGraphicFramePr,)?graphic$/.test(
        sequence,
      )
    )
      fail("unsupported-inline-content");
    const graphic = one(inline, A, "graphic");
    const graphicData = one(graphic, A, "graphicData");
    one(graphicData, C, "chart");
    if (
      children(graphicData).length !== 1 ||
      graphicData.getAttribute("uri") !== C
    )
      fail("unsupported-chart-graphic");
    for (const lock of Array.from(
      root.getElementsByTagNameNS(A, "graphicFrameLocks"),
    )) {
      if (["1", "true", "on"].includes(lock.getAttribute("noMove") ?? ""))
        fail("chart-move-locked");
    }
    if (
      Array.from(inline.attributes).some(
        (attr) =>
          attr.namespaceURI !== XMLNS &&
          (attr.namespaceURI ||
            !["distT", "distB", "distL", "distR"].includes(attr.name)),
      )
    )
      fail("unsupported-inline-attributes");
    const extent = one(inline, WP, "extent");
    integer(extent.getAttribute("cx"), 1, 2147483647);
    integer(extent.getAttribute("cy"), 1, 2147483647);
    const doc = root.ownerDocument!;
    const element = (name: string): XmlElement =>
      doc.createElementNS(WP, "wp:" + name);
    const anchor = element("anchor");
    const attrs: Record<string, string> = {
      distT: String(emu(placement.distances.top, true)),
      distR: String(emu(placement.distances.right, true)),
      distB: String(emu(placement.distances.bottom, true)),
      distL: String(emu(placement.distances.left, true)),
      simplePos: "0",
      relativeHeight: String(
        integer(String(placement.relativeHeight), 0, 4294967295),
      ),
      behindDoc: placement.wrap === "behind" ? "1" : "0",
      locked: placement.locked ? "1" : "0",
      layoutInCell: "1",
      allowOverlap: placement.allowOverlap ? "1" : "0",
    };
    for (const attr of Array.from(inline.attributes)) {
      if (attr.namespaceURI === XMLNS)
        anchor.setAttributeNS(XMLNS, attr.name, attr.value);
    }
    for (const [key, value] of Object.entries(attrs))
      anchor.setAttribute(key, value);
    const simple = element("simplePos");
    simple.setAttribute("x", "0");
    simple.setAttribute("y", "0");
    anchor.appendChild(simple);
    const position = (
      name: string,
      reference: string,
      offset: number,
      align: string | undefined,
      allowedAlign: ReadonlySet<string>,
    ): void => {
      const el = element(name);
      el.setAttribute("relativeFrom", reference);
      if (align !== undefined) {
        if (!allowedAlign.has(align)) fail("invalid-anchor-align");
        const value = element("align");
        value.appendChild(doc.createTextNode(align));
        el.appendChild(value);
      } else {
        const value = element("posOffset");
        value.appendChild(doc.createTextNode(String(emu(offset))));
        el.appendChild(value);
      }
      anchor.appendChild(el);
    };
    position(
      "positionH",
      placement.horizontal,
      placement.x,
      placement.alignH,
      new Set(["left", "center", "ctr", "right", "inside", "outside"]),
    );
    position(
      "positionV",
      placement.vertical,
      placement.y,
      placement.alignV,
      new Set(["top", "center", "ctr", "bottom", "inside", "outside"]),
    );
    const wrap = element(
      placement.wrap === "square"
        ? "wrapSquare"
        : placement.wrap === "topAndBottom"
          ? "wrapTopAndBottom"
          : "wrapNone",
    );
    if (placement.wrap === "square") wrap.setAttribute("wrapText", "bothSides");
    if (!["square", "topAndBottom", "front", "behind"].includes(placement.wrap))
      fail("unsupported-chart-wrap");
    for (const node of Array.from(inline.childNodes)) {
      if (node.nodeType === 1 && (node as XmlElement).localName === "docPr")
        anchor.appendChild(wrap);
      anchor.appendChild(node.cloneNode(true));
    }
    root.replaceChild(anchor, inline);
    const anchoredRun = projectOpaqueRunElement(root);
    if (
      !anchoredRun ||
      anchoredRun.placement !== "anchor" ||
      anchoredRun.width !== run.width ||
      anchoredRun.height !== run.height ||
      JSON.stringify(anchoredRun.relationshipIds) !==
        JSON.stringify(run.relationshipIds)
    )
      fail("anchor-reprojection-failed");
    const actual = readNativeChartAnchor(anchoredRun);
    if (!actual) fail("unsupported-anchor-result");
    // Prove that extracting the preserved payload and restoring only the
    // original container recovers the original expanded-name signature.
    const reversed = inline.cloneNode(false) as XmlElement;
    for (const node of Array.from(anchor.childNodes)) {
      if (
        node === simple ||
        node === wrap ||
        (node.nodeType === 1 &&
          ["positionH", "positionV"].includes(
            (node as XmlElement).localName ?? "",
          ))
      )
        continue;
      reversed.appendChild(node.cloneNode(true));
    }
    root.replaceChild(reversed, anchor);
    if (projectOpaqueRunElement(root)?.signature !== run.signature)
      fail("chart-payload-changed");
    return {
      kind: "planned",
      plan: {
        original: {
          ownerPath: resolved.object.ownerPath,
          ordinal: resolved.object.ordinal,
          signature: run.signature,
        },
        anchoredRun,
        placement: actual,
        chartPath: resolved.object.chartPath,
        ...(resolved.object.workbookPath
          ? { workbookPath: resolved.object.workbookPath }
          : {}),
      },
    };
  } catch (error) {
    return {
      kind: "unsupported",
      reason: error instanceof Error ? error.message : "chart-anchor-failed",
    };
  }
}

/**
 * Plan a same-owner movement of an imported, explicit-offset anchor.
 * This is not reanchoring: wp:anchor@locked protects paragraph ownership,
 * while a:graphicFrameLocks@noMove protects the geometry.
 * Mutate only the two posOffset text nodes and prove the reverse operation
 * recovers the original signature. Preserve all other XML and OPC parts.
 */
export function planNativeChartMove(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  x: number,
  y: number,
): AnchorResult {
  try {
    if (!source || run.placement !== "anchor") fail("unsupported-chart-run");
    const matches = (source.opaqueObjects ?? []).filter(
      (object) =>
        object.kind === "chart" &&
        object.ownerPath === source.mainDocumentPart &&
        object.signature === run.signature &&
        object.fragmentXml === run.fragmentXml &&
        object.geometry?.placement === "anchor",
    );
    // Do not resolve a duplicate in another story by guessing the main owner.
    if (
      matches.length !== 1 ||
      (source.opaqueObjects ?? []).filter(
        (object) => object.signature === run.signature,
      ).length !== 1
    )
      fail("ambiguous-or-missing-chart-owner");
    const resolved = resolveNativeChart(source, matches[0]!);
    if (resolved.kind !== "projected") fail(resolved.reason);
    const original = readNativeChartAnchor(run);
    if (!original || !original.allowOverlap)
      fail("unsupported-anchor-placement");
    const root = parse(run);
    const anchor = one(root, WP, "anchor");
    for (const lock of Array.from(
      root.getElementsByTagNameNS(A, "graphicFrameLocks"),
    )) {
      if (["1", "true", "on"].includes(lock.getAttribute("noMove") ?? ""))
        fail("chart-move-locked");
    }
    const graphicData = one(one(anchor, A, "graphic"), A, "graphicData");
    one(graphicData, C, "chart");
    if (
      children(graphicData).length !== 1 ||
      graphicData.getAttribute("uri") !== C
    )
      fail("unsupported-chart-graphic");
    const extent = one(anchor, WP, "extent");
    if (
      integer(extent.getAttribute("cx"), 1, 2147483647) / EMU_PER_PX !==
        run.width ||
      integer(extent.getAttribute("cy"), 1, 2147483647) / EMU_PER_PX !==
        run.height
    )
      fail("stale-chart-extent");
    const h = one(one(anchor, WP, "positionH"), WP, "posOffset");
    const v = one(one(anchor, WP, "positionV"), WP, "posOffset");
    const offsetNode = (el: XmlElement) => {
      if (el.childNodes.length !== 1 || el.firstChild?.nodeType !== 3)
        fail("unsupported-offset-content");
      return el.firstChild!;
    };
    const hText = offsetNode(h);
    const vText = offsetNode(v);
    const oldX = hText.nodeValue;
    const oldY = vText.nodeValue;
    const nextX = emu(x);
    const nextY = emu(y);
    if (nextX === emu(original.x) && nextY === emu(original.y))
      fail("unchanged-chart-position");
    hText.nodeValue = String(nextX);
    vText.nodeValue = String(nextY);
    const anchoredRun = projectOpaqueRunElement(root);
    if (
      !anchoredRun ||
      anchoredRun.placement !== "anchor" ||
      anchoredRun.width !== run.width ||
      anchoredRun.height !== run.height ||
      JSON.stringify(anchoredRun.relationshipIds) !==
        JSON.stringify(run.relationshipIds)
    )
      fail("anchor-reprojection-failed");
    const actual = readNativeChartAnchor(anchoredRun);
    if (
      !actual ||
      JSON.stringify(actual) !==
        JSON.stringify({
          ...original,
          x: nextX / EMU_PER_PX,
          y: nextY / EMU_PER_PX,
        })
    )
      fail("unexpected-anchor-change");
    hText.nodeValue = oldX;
    vText.nodeValue = oldY;
    if (projectOpaqueRunElement(root)?.signature !== run.signature)
      fail("chart-payload-changed");
    return {
      kind: "planned",
      plan: {
        original: {
          ownerPath: resolved.object.ownerPath,
          ordinal: resolved.object.ordinal,
          signature: run.signature,
        },
        anchoredRun,
        placement: actual,
        chartPath: resolved.object.chartPath,
        ...(resolved.object.workbookPath
          ? { workbookPath: resolved.object.workbookPath }
          : {}),
      },
    };
  } catch (error) {
    return {
      kind: "unsupported",
      reason: error instanceof Error ? error.message : "chart-move-failed",
    };
  }
}

/** Re-derive the only two authorized chart anchor operations at export. */
export function planNativeChartAnchorEdit(
  source: EditorDocxSourcePackage | undefined,
  run: EditorOpaqueRunData,
  placement: NativeChartAnchorPlacement,
): AnchorResult {
  if (run.placement === "inline")
    return planNativeChartAnchor(source, run, placement);
  const original = readNativeChartAnchor(run);
  if (
    !original ||
    original.horizontal !== placement.horizontal ||
    original.vertical !== placement.vertical ||
    original.wrap !== placement.wrap ||
    original.relativeHeight !== placement.relativeHeight ||
    original.locked !== placement.locked ||
    original.allowOverlap !== placement.allowOverlap ||
    original.alignH !== placement.alignH ||
    original.alignV !== placement.alignV ||
    original.distances.top !== placement.distances.top ||
    original.distances.right !== placement.distances.right ||
    original.distances.bottom !== placement.distances.bottom ||
    original.distances.left !== placement.distances.left
  )
    return {
      kind: "unsupported",
      reason: "unsupported-anchor-property-change",
    };
  return planNativeChartMove(source, run, placement.x, placement.y);
}
