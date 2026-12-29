import type { EditorFontInfo } from "@/core/model.js";
import {
  readEmbeddedFont,
  embeddedFontTags,
} from "@/ooxml/word/embeddedFonts.js";
import type { OasisPdfFontResource } from "@/export/pdf/OasisPdfWriter.js";
import {
  loadFontAsset,
  isCourierFamily,
  resolveFontFamilyForRendering,
  OFFICE_COMPAT_FONT_FAMILIES,
  ROBOTO_FONT_FILES,
} from "./officeFontAssets.js";
import { getRemotePdfFontFaces } from "@/text/fonts/remoteWebFonts.js";

export interface PdfFontResolveOptions {
  fontFamily?: string | null;
  bold?: boolean | null;
  italic?: boolean | null;
}

export interface PdfRegisteredFontFace {
  key: string;
  family: string;
  bold: boolean;
  italic: boolean;
  writerResourceName: string;
  pdfResource: OasisPdfFontResource;
}

export interface PdfBundledFontLoadOptions {
  families?: Iterable<string | null | undefined>;
}

const BASE14_HELVETICA_FACES: PdfRegisteredFontFace[] = [
  {
    key: "helvetica:regular",
    family: "Helvetica",
    bold: false,
    italic: false,
    writerResourceName: "F1",
    pdfResource: { kind: "base14", resourceName: "F1", baseFont: "Helvetica" },
  },
  {
    key: "helvetica:bold",
    family: "Helvetica",
    bold: true,
    italic: false,
    writerResourceName: "F2",
    pdfResource: {
      kind: "base14",
      resourceName: "F2",
      baseFont: "Helvetica-Bold",
    },
  },
  {
    key: "helvetica:italic",
    family: "Helvetica",
    bold: false,
    italic: true,
    writerResourceName: "F3",
    pdfResource: {
      kind: "base14",
      resourceName: "F3",
      baseFont: "Helvetica-Oblique",
    },
  },
  {
    key: "helvetica:bolditalic",
    family: "Helvetica",
    bold: true,
    italic: true,
    writerResourceName: "F4",
    pdfResource: {
      kind: "base14",
      resourceName: "F4",
      baseFont: "Helvetica-BoldOblique",
    },
  },
];

function faceKey(family: string, bold: boolean, italic: boolean): string {
  return `${family.toLowerCase()}:${bold ? "bold" : "regular"}${italic ? "italic" : ""}`;
}

function pdfResourceNamePrefix(family: string): string {
  return family.replace(/[^A-Za-z0-9_]/g, "");
}

export class PdfFontRegistry {
  private readonly faces = new Map<string, PdfRegisteredFontFace>();
  private fallbackFamily = "Helvetica";

  constructor() {
    for (const face of BASE14_HELVETICA_FACES) {
      this.registerFontFace(face);
    }
  }

  registerFontFace(face: PdfRegisteredFontFace): void {
    this.faces.set(faceKey(face.family, face.bold, face.italic), face);
  }

  registerEmbeddedFonts(fonts?: EditorFontInfo[]): void {
    for (const { embedded } of fonts ?? []) {
      if (!embedded) continue;
      for (const [style] of embeddedFontTags) {
        const face = embedded.faces[style];
        const fontData = face && readEmbeddedFont(face);
        if (!fontData) continue;
        const family = embedded.alias;
        const bold = style === "bold" || style === "bolditalic";
        const italic = style === "italic" || style === "bolditalic";
        const resourceName = family + style;
        this.registerFontFace({
          key: faceKey(family, bold, italic),
          family,
          bold,
          italic,
          writerResourceName: resourceName,
          pdfResource: { kind: "unicode", resourceName, family, fontData },
        });
      }
    }
  }

  resolveFontFace(options: PdfFontResolveOptions): PdfRegisteredFontFace {
    const family = isCourierFamily(options.fontFamily)
      ? "Courier"
      : resolveFontFamilyForRendering(options.fontFamily);
    const bold = Boolean(options.bold);
    const italic = Boolean(options.italic);

    return (
      this.faces.get(faceKey(family, bold, italic)) ??
      this.faces.get(faceKey(family, false, false)) ??
      this.faces.get(faceKey(this.fallbackFamily, bold, italic)) ??
      this.faces.get(faceKey(this.fallbackFamily, false, false))!
    );
  }

  getPdfFontResources(): OasisPdfFontResource[] {
    const resources = new Map<string, OasisPdfFontResource>();
    for (const face of this.faces.values()) {
      resources.set(face.pdfResource.resourceName, face.pdfResource);
    }
    return Array.from(resources.values());
  }

  async loadBundledUnicodeFaces(
    options: PdfBundledFontLoadOptions = {},
  ): Promise<void> {
    const requestedFamilies = options.families
      ? new Set(
          Array.from(options.families)
            .map(resolveFontFamilyForRendering)
            .map((family): string => family.toLowerCase()),
        )
      : null;
    const matchedFamilies =
      await this.registerOfficeCompatibleFaces(requestedFamilies);

    const shouldLoadRoboto =
      !requestedFamilies ||
      requestedFamilies.has("roboto") ||
      Array.from(requestedFamilies).some(
        (family): boolean =>
          family !== "helvetica" && !matchedFamilies.has(family),
      );
    if (!shouldLoadRoboto) {
      return;
    }

    for (const [style, assetUrl] of Object.entries(ROBOTO_FONT_FILES)) {
      const fontData = await loadFontAsset(assetUrl);
      if (!fontData) {
        continue;
      }
      const bold = style === "bold" || style === "bolditalic";
      const italic = style === "italic" || style === "bolditalic";
      const resourceName = `Roboto${style[0]!.toUpperCase()}${style.slice(1)}`;
      this.registerFontFace({
        key: `roboto:${style}`,
        family: "Roboto",
        bold,
        italic,
        writerResourceName: resourceName,
        pdfResource: {
          kind: "unicode",
          resourceName,
          family: "Roboto",
          fontData,
        },
      });
      this.fallbackFamily = "Roboto";
    }
  }

  async loadRemoteWebFontFaces(
    options: PdfBundledFontLoadOptions = {},
  ): Promise<void> {
    if (!options.families) return;
    const faces = await getRemotePdfFontFaces(options.families);
    for (const face of faces) {
      const resourceName = `Remote${pdfResourceNamePrefix(
        face.postscriptName || face.family,
      )}`;
      this.registerFontFace({
        key: faceKey(face.family, face.bold, face.italic),
        family: face.family,
        bold: face.bold,
        italic: face.italic,
        writerResourceName: resourceName,
        pdfResource: {
          kind: "unicode",
          resourceName,
          family: face.family,
          fontData: face.fontData,
          postscriptName: face.postscriptName,
        },
      });
    }
  }

  private async registerOfficeCompatibleFaces(
    requestedFamilies: Set<string> | null,
  ): Promise<Set<string>> {
    const matchedFamilies = new Set<string>();
    const courierFamilies = Array.from(requestedFamilies ?? []).filter(
      isCourierFamily,
    );
    if (courierFamilies.length) {
      for (const family of courierFamilies) matchedFamilies.add(family);
      const variants = [
        { bold: false, italic: false, baseFont: "Courier" },
        { bold: true, italic: false, baseFont: "Courier-Bold" },
        { bold: false, italic: true, baseFont: "Courier-Oblique" },
        { bold: true, italic: true, baseFont: "Courier-BoldOblique" },
      ];
      for (const { bold, italic, baseFont } of variants) {
        const resourceName = pdfResourceNamePrefix(baseFont);
        this.registerFontFace({
          family: "Courier",
          bold,
          italic,
          key: faceKey("Courier", bold, italic),
          writerResourceName: resourceName,
          pdfResource: { kind: "base14", resourceName, baseFont },
        });
      }
    }
    for (const familyDefinition of OFFICE_COMPAT_FONT_FAMILIES) {
      const familyNames = [
        familyDefinition.family,
        ...familyDefinition.aliases,
      ].map((family): string => family.toLowerCase());
      const shouldLoad =
        !requestedFamilies ||
        familyNames.some((family): boolean => requestedFamilies.has(family));
      if (!shouldLoad) {
        continue;
      }

      for (const family of familyNames) {
        matchedFamilies.add(family);
      }

      const registeredFaces: PdfRegisteredFontFace[] = [];
      for (const [style, assetUrl] of Object.entries(familyDefinition.files)) {
        const fontData = await loadFontAsset(assetUrl);
        if (!fontData) {
          continue;
        }
        const bold = style === "bold" || style === "bolditalic";
        const italic = style === "italic" || style === "bolditalic";
        const resourceName = `${pdfResourceNamePrefix(familyDefinition.family)}${style[0]!.toUpperCase()}${style.slice(1)}`;
        const face: PdfRegisteredFontFace = {
          key: `${familyDefinition.family.toLowerCase()}:${style}`,
          family: familyDefinition.family,
          bold,
          italic,
          writerResourceName: resourceName,
          pdfResource: {
            kind: "unicode",
            resourceName,
            family: familyDefinition.family,
            fontData,
          },
        };
        this.registerFontFace(face);
        registeredFaces.push(face);
      }

      for (const alias of familyDefinition.aliases) {
        for (const face of registeredFaces) {
          this.registerFontFace({
            ...face,
            key: `${alias.toLowerCase()}:${face.key.split(":")[1]}`,
            family: alias,
          });
        }
      }
    }
    return matchedFamilies;
  }
}
