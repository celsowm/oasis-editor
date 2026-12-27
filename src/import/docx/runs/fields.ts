import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorLegacyFormFieldData,
  EditorTextStyle,
} from "@/core/model.js";
import { parseFfData } from "@/ooxml/word/legacyFormFields.js";
import {
  WORD_NS,
  getAttributeValue,
  getChildrenByTagNameNS,
} from "../xmlHelpers.js";
import {
  canProjectFieldResult,
  inspectScalarFieldSpan,
} from "./fieldPreservation.js";
import { projectScalarFieldInstruction } from "./fieldProjection.js";
import { readRunText } from "./runText.js";
import type { ImportedRun } from "./types.js";

interface FieldEntry {
  beginIndex: number;
  instruction: string;
  beginStyles?: EditorTextStyle;
  nested: boolean;
}

function fieldFlags(element: XmlElement): {
  fieldLock?: boolean;
  dirty?: boolean;
} {
  const lock = getAttributeValue(element, "fldLock");
  const dirty = getAttributeValue(element, "dirty");
  const fieldLock = lock === "true" || lock === "1" || lock === "on";
  const isDirty = dirty === "true" || dirty === "1" || dirty === "on";
  return {
    ...(fieldLock ? { fieldLock: true } : {}),
    ...(isDirty ? { dirty: true } : {}),
  };
}

function readFormField(
  element: XmlElement,
): EditorLegacyFormFieldData | undefined {
  let formField: EditorLegacyFormFieldData | undefined;
  for (const node of Array.from(element.childNodes)) {
    if (
      node.nodeType === 1 &&
      node.localName === "ffData" &&
      node.namespaceURI === WORD_NS
    ) {
      formField = parseFfData(node as XmlElement);
    }
  }
  return formField;
}

function displayText(runs: ImportedRun[]): string {
  return runs.map((run) => run.text).join("") || "1";
}

export function isFieldControl(element: XmlElement): boolean {
  return (
    element.namespaceURI === WORD_NS &&
    (element.localName === "fldChar" ||
      element.localName === "instrText" ||
      element.localName === "delInstrText")
  );
}

/** A field can span several runs, but its stack belongs to one container. */
export class RunFields {
  private readonly stack: FieldEntry[] = [];

  constructor(private readonly runs: ImportedRun[]) {}

  get active(): boolean {
    return this.stack.length > 0;
  }

  private markParentsNested(): void {
    for (const parent of this.stack) parent.nested = true;
  }

  appendSimple(element: XmlElement, result: ImportedRun[]): void {
    const instruction =
      element.getAttribute("w:instr") ??
      element.getAttributeNS(WORD_NS, "instr") ??
      element.getAttribute("instr") ??
      "";
    const field = projectScalarFieldInstruction(instruction);
    const flags = fieldFlags(element);
    if (
      field &&
      !flags.fieldLock &&
      !flags.dirty &&
      !this.active &&
      canProjectFieldResult(result)
    ) {
      this.runs.push({
        text: displayText(result),
        styles: result.find((run) => run.styles)?.styles,
        field,
      });
      return;
    }
    this.markParentsNested();
    this.runs.push(
      { text: "", fieldChar: { kind: "begin", ...flags } },
      { text: "", fieldInstruction: instruction },
      { text: "", fieldChar: { kind: "separate" } },
      ...result,
      { text: "", fieldChar: { kind: "end" } },
    );
  }

  appendControls(children: XmlElement[], styles?: EditorTextStyle): void {
    for (const child of children) {
      if (child.namespaceURI !== WORD_NS) continue;
      if (child.localName === "fldChar") {
        this.appendFieldChar(child, styles);
      } else if (
        child.localName === "instrText" ||
        child.localName === "delInstrText"
      ) {
        const instruction = child.textContent ?? "";
        this.runs.push({
          text: "",
          fieldInstruction: instruction,
          ...(styles ? { styles } : {}),
        });
        const entry = this.stack.at(-1);
        if (entry) entry.instruction += instruction;
      } else {
        const text = readRunText(child);
        if (text)
          this.runs.push({
            text,
            ...(styles ? { styles: { ...styles } } : {}),
          });
      }
    }
  }

  private appendFieldChar(element: XmlElement, styles?: EditorTextStyle): void {
    const kind = getAttributeValue(element, "fldCharType");
    if (kind !== "begin" && kind !== "separate" && kind !== "end") return;
    const formField = kind === "begin" ? readFormField(element) : undefined;
    this.runs.push({
      text: "",
      fieldChar: {
        kind,
        ...fieldFlags(element),
        ...(formField ? { formField } : {}),
      },
      ...(styles ? { styles } : {}),
    });
    if (kind === "begin") {
      this.markParentsNested();
      this.stack.push({
        beginIndex: this.runs.length - 1,
        instruction: "",
        nested: this.active,
        beginStyles: styles,
      });
    } else if (kind === "end") {
      const entry = this.stack.pop();
      if (entry) this.collapseFieldIfSimple(entry);
    }
  }

  private collapseFieldIfSimple(entry: FieldEntry): void {
    if (entry.nested) return;
    const field = projectScalarFieldInstruction(entry.instruction);
    if (!field) return;
    const result = inspectScalarFieldSpan(this.runs.slice(entry.beginIndex));
    if (!result) return;
    const styles =
      result.find((run) => run.styles)?.styles ?? entry.beginStyles;
    this.runs.length = entry.beginIndex;
    this.runs.push({
      text: displayText(result),
      ...(styles ? { styles } : {}),
      field,
    });
  }
}

export function getRunInstructionText(runElement: XmlElement): string {
  return getChildrenByTagNameNS(runElement, WORD_NS, "instrText")
    .map((element): string => element.textContent ?? "")
    .join("");
}
