import type JSZip from "jszip";
import type { AssetRegistry } from "../assetRegistry.js";
import type { DocxImportTheme } from "../theme.js";
import { type Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorBlockNode,
  EditorOpaqueRunData,
  EditorHorizontalRuleRunData,
  EditorSignatureLineRunData,
  EditorTextStyle,
  EditorImageRunData,
  EditorTextBoxData,
  EditorMathExpression,
  EditorRevision,
  EditorRunBase,
  EditorCustomXmlWrapper,
  EditorSdtBlockWrapper,
  PageNumberFormat,
  EditorRubyData,
} from "@/core/model.js";

export type ParseNestedBlocks = (
  container: XmlElement,
) => Promise<EditorBlockNode[]>;

/**
 * A `w:bookmarkStart` / `w:bookmarkEnd` marker carried through the run stream as
 * a zero-length transient run. The import driver extracts these into the
 * document-level bookmark registry once paragraph ids and offsets are known.
 */
export interface ImportedBookmarkMarker {
  kind: "start" | "end";
  docxId: string;
  name?: string;
  colFirst?: number;
  colLast?: number;
}

/**
 * A `w:commentRangeStart` / `w:commentRangeEnd` marker carried through the run
 * stream as a zero-length transient run. The import driver extracts these into
 * the document-level comment registry once paragraph ids and offsets are known.
 */
export interface ImportedCommentMarker {
  kind: "start" | "end";
  docxId: string;
}

/**
 * A `w:permStart` / `w:permEnd` marker carried through the run stream as a
 * zero-length transient run. The import driver extracts these into the
 * document-level permission-range registry once paragraph ids and offsets are
 * known.
 */
export interface ImportedPermissionMarker {
  kind: "start" | "end";
  docxId: string;
  editorGroup?: string;
  editor?: string;
  colFirst?: number;
  colLast?: number;
}

export interface ImportedRun {
  opaque?: EditorOpaqueRunData;
  text: string;
  image?: EditorImageRunData;
  textBox?: EditorTextBoxData;
  horizontalRule?: EditorHorizontalRuleRunData;
  signatureLine?: EditorSignatureLineRunData;
  styles?: EditorTextStyle;
  /** Tracked insertion/deletion, optionally paired as a Word move. */
  revision?: EditorRevision;
  directionWrapper?: { kind: "dir" | "bdo"; val: "ltr" | "rtl" };
  /** Zero-length move range start/end marker retained in inline order. */
  revisionRangeMarker?: EditorRunBase["revisionRangeMarker"];
  /** Enclosing inline `w:sdt` wrappers, outermost first. */
  sdtWrappers?: EditorSdtBlockWrapper[];
  /** Enclosing inline `w:customXml` wrappers, outermost first. */
  customXmlWrappers?: EditorCustomXmlWrapper[];
  field?:
    | {
        type: "PAGE" | "NUMPAGES";
        format?: PageNumberFormat;
      }
    | {
        type: "DATE";
        /** `\@` picture (e.g. "M/d/yyyy"). Absent ⇒ default. */
        dateFormat?: string;
      }
    | {
        type: "REF" | "PAGEREF";
        /** Target bookmark name the cross-reference points at. */
        bookmark?: string;
      };
  /** Preserved `w:fldChar` control char (complex fields). Zero-length marker. */
  fieldChar?: {
    kind: "begin" | "separate" | "end";
    fieldLock?: boolean;
    dirty?: boolean;
  };
  /** Preserved `w:instrText` / `w:delInstrText`. Zero-length marker. */
  fieldInstruction?: string;
  footnoteReference?: {
    docxId: string;
    customMark?: string;
    customMarkFollows?: true;
  };
  endnoteReference?: {
    docxId: string;
    customMark?: string;
    customMarkFollows?: true;
  };
  /** `w:separator` / `w:continuationSeparator` marker inside a note separator story. */
  noteSeparator?: "separator" | "continuationSeparator";
  bookmark?: ImportedBookmarkMarker;
  comment?: ImportedCommentMarker;
  permission?: ImportedPermissionMarker;
  sym?: { font: string; char: string };
  math?: EditorMathExpression;
  ruby?: EditorRubyData;
  rubySourceXml?: string;
}

export interface RunImportContext {
  zip: JSZip;
  relsMap: Map<string, string>;
  assets: AssetRegistry;
  theme: DocxImportTheme;
  parseNestedBlocks?: ParseNestedBlocks;
}

export interface ImportedHyperlink {
  href: string | null;
  tooltip?: string;
  history?: boolean;
  docLocation?: string;
}
