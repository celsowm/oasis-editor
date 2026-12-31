import type { EditorParagraphNode } from "@/core/model.js";

function hashWordId(seed: string): string {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const value = (hash >>> 0) & 0x7fffffff;
  return (value || 1).toString(16).toUpperCase().padStart(8, "0");
}

function wordParaId(paragraph: EditorParagraphNode, ordinal: number): string {
  return hashWordId(`oasis:para:${paragraph.id}:${ordinal}`);
}

function wordTextId(paragraph: EditorParagraphNode, ordinal: number): string {
  return hashWordId(`oasis:text:${paragraph.id}:${ordinal}`);
}

/**
 * Ensures every serialized `<w:p>` has Word's 8-hex paragraph identity
 * attributes. Existing imported `w14:paraId`/`w14:textId` values are retained;
 * missing or newly created paragraphs receive deterministic IDs derived from
 * the editor paragraph identity so canonical and source-backed exports agree.
 */
export function ensureParagraphWordIdentity(
  xml: string,
  paragraph: EditorParagraphNode,
): string {
  let ordinal = 0;
  return xml.replace(/<w:p(?=[\s/>])([^>]*?)(\/?)>/g, (match, attrs: string, close: string) => {
    const index = ordinal;
    ordinal += 1;
    const additions: string[] = [];
    if (!/\b(?:w14:)?paraId\s*=/.test(attrs)) {
      additions.push(`w14:paraId="${wordParaId(paragraph, index)}"`);
    }
    if (!/\b(?:w14:)?textId\s*=/.test(attrs)) {
      additions.push(`w14:textId="${wordTextId(paragraph, index)}"`);
    }
    if (additions.length === 0) return match;
    if (!/\bxmlns:w14\s*=/.test(attrs)) {
      additions.push(
        'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"',
      );
    }
    const trimmed = attrs.replace(/\s+$/, "");
    return `<w:p${trimmed} ${additions.join(" ")}${close}>`;
  });
}
