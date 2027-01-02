import type { EditorNamedStyle, EditorTextRun } from "@/core/model.js";
import { visitRun } from "@/core/model.js";
import type { DocContext } from "@/export/docx/docxTypes.js";
import { escapeXml } from "@/export/docx/xmlUtils.js";
import { materializeRunStyle } from "./styleMaterialization.js";
import { serializeRunProperties } from "./runPropertiesXml.js";
import { serializeRunText } from "./runTextXml.js";
import { serializeImageRun } from "./imageRunXml.js";
import { serializeNativeSmartArtRun } from "./nativeSmartArtRunXml.js";
import { serializeNativeChartRun } from "./nativeChartRunXml.js";
import {
  serializeTextBoxRun,
  type SerializeBlocksXml,
} from "./textBoxRunXml.js";
import {
  serializeFieldRun,
  serializeFieldCharRun,
  serializeInstrTextRun,
} from "./fieldRunXml.js";
import {
  serializeFootnoteRefMarker,
  serializeFootnoteReference,
} from "./footnoteRunXml.js";
import { serializeHorizontalRuleRun } from "./horizontalRuleRunXml.js";
import { serializeSignatureLineRun } from "./signatureLineRunXml.js";
import {
  serializeEndnoteRefMarker,
  serializeEndnoteReference,
} from "./endnoteRunXml.js";
import { wrapRunWithHyperlink } from "./hyperlinkXml.js";
import { serializeMathExpression } from "./mathXml.js";
import {
  createEditorRunSemanticSignature,
  getEditorRunOoxmlSource,
} from "@/ooxml/word/sourceFragments.js";
import {
  mergeRunOoxmlSourceIntoGeneratedXml,
  serializeRunFromOoxmlSource,
} from "./sourceRunXml.js";
import {
  serializeDeletionRunContent,
  serializeMoveRangeMarker,
  serializeRunRevisionWrapper,
} from "./revisionXml.js";

export function serializeRun(
  run: EditorTextRun,
  context: DocContext,
  paragraphStyleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
): string {
  if (run.kind === "ruby") {
    const source = getEditorRunOoxmlSource(run);
    if (
      source &&
      source.semanticSignature === createEditorRunSemanticSignature(run)
    ) {
      return source.xml;
    }
    if (run.ruby.restricted) {
      throw new Error(
        "Cannot export an edited ruby guide with unsupported formatting.",
      );
    }
  }
  if (run.revisionRangeMarker) {
    return serializeMoveRangeMarker(run.revisionRangeMarker);
  }
  if ((run as { __isFootnoteRefMarker?: boolean }).__isFootnoteRefMarker) {
    return serializeFootnoteRefMarker();
  }
  if ((run as { __isEndnoteRefMarker?: boolean }).__isEndnoteRefMarker) {
    return serializeEndnoteRefMarker();
  }

  if (run.kind === "opaque") {
    const trusted = context.authorizedOpaqueFragments?.get(
      run.opaque.fragmentXml,
    );
    if (
      !trusted ||
      run.text !== "\uFFFC" ||
      trusted.signature !== run.opaque.signature ||
      trusted.kind !== run.opaque.objectKind ||
      JSON.stringify(trusted.relationshipIds) !==
        JSON.stringify(run.opaque.relationshipIds)
    ) {
      throw new Error(
        "Opaque DOCX objects require source-backed export with an unchanged, authorized source fragment.",
      );
    }
    return `<w:r>${serializeRunProperties(run.styles)}${run.opaque.fragmentXml}</w:r>`;
  }

  const preservedSourceXml = serializeRunFromOoxmlSource(run);
  if (preservedSourceXml) {
    return preservedSourceXml;
  }

  const materializedRunStyle = materializeRunStyle(
    run,
    paragraphStyleId,
    styles,
  );
  const runProps = (): string => serializeRunProperties(materializedRunStyle);
  const asText = (): string =>
    `<w:r>${runProps()}${serializeRunText(run.text, run.styles?.positionalTab)}</w:r>`;

  // Dispatch by run kind, exhaustively: adding a `RunKind` variant forces a
  // branch here (compile error otherwise), so DOCX export can never silently
  // drop a new inline object. The object serializers may still decline (return
  // null) — e.g. an image with no relationship — in which case the run falls
  // back to plain text, preserving the previous behaviour.
  const generatedXml = visitRun(run, {
    footnoteReference: (r): string =>
      serializeFootnoteReference(r, materializedRunStyle, context) ?? asText(),
    endnoteReference: (r): string =>
      serializeEndnoteReference(r, materializedRunStyle, context) ?? asText(),
    fieldChar: (r): string => serializeFieldCharRun(r.fieldChar!, runProps()),
    fieldInstruction: (r): string =>
      serializeInstrTextRun(r.fieldInstruction!, runProps()),
    field: (r): string => serializeFieldRun(r.field!, runProps(), r.text),
    textBox: (r): string =>
      serializeTextBoxRun(
        r,
        r.textBox!,
        context,
        styles,
        runProps(),
        serializeBlocksXml,
      ),
    nativeChart: (r): string => {
      const rId = context.chartMap.get(r.id);
      if (rId) {
        const result = serializeNativeChartRun(r.id, rId, context, runProps());
        if (result !== null) {
          return result;
        }
      }
      return asText();
    },
    nativeSmartArt: (r): string =>
      serializeNativeSmartArtRun(r.id, context, runProps()),
    image: (r): string => {
      const rId = context.imageMap.get(r.id);
      if (rId) {
        const result = serializeImageRun(r.id, rId, context, runProps());
        if (result !== null) {
          return result;
        }
      }
      return asText();
    },
    sym: (r): string =>
      `<w:r>${runProps()}<w:sym w:font="${escapeXml(r.sym!.font)}" w:char="${r.sym!.char}"/></w:r>`,
    ruby: (r): string => {
      const ruby = r.ruby;
      const halfPoints = (points: number): number =>
        Math.max(2, Math.min(3168, Math.round(points * 2)));
      const align =
        ruby.align === "distributeLetter"
          ? "distributeLetter"
          : ruby.align === "distributeSpace"
            ? "distributeSpace"
            : ruby.align === "left" ||
                ruby.align === "right" ||
                ruby.align === "rightVertical"
              ? ruby.align
              : "center";
      const raise = Math.max(0, Math.min(3168, Math.round(ruby.raise * 2)));
      const rubyProps = `<w:rubyPr><w:rubyAlign w:val="${align}"/><w:hps w:val="${halfPoints(ruby.size)}"/><w:hpsRaise w:val="${raise}"/><w:hpsBaseText w:val="${halfPoints(ruby.baseSize)}"/>${ruby.lang ? `<w:lid w:val="${escapeXml(ruby.lang)}"/>` : ""}</w:rubyPr>`;
      const reading = ruby.readingRuns
        ? ruby.readingRuns
            .map(
              (span) =>
                `<w:r>${serializeRunProperties(span.styles)}${serializeRunText(span.text)}</w:r>`,
            )
            .join("")
        : `<w:r>${serializeRunProperties(ruby.styles)}${serializeRunText(ruby.ruby)}</w:r>`;
      const base = ruby.baseRuns
        ? ruby.baseRuns
            .map(
              (span) =>
                `<w:r>${serializeRunProperties(span.styles)}${serializeRunText(span.text)}</w:r>`,
            )
            .join("")
        : `<w:r>${runProps()}${serializeRunText(r.text)}</w:r>`;
      return `<w:r><w:ruby>${rubyProps}<w:rt>${reading}</w:rt><w:rubyBase>${base}</w:rubyBase></w:ruby></w:r>`;
    },
    math: (r): string => serializeMathExpression(r.math!),
    opaque: (): string => {
      throw new Error("Unexpected opaque serializer dispatch");
    },
    horizontalRule: (r): string =>
      serializeHorizontalRuleRun(r.horizontalRule!, runProps()),
    signatureLine: (r): string =>
      serializeSignatureLineRun(
        r.id,
        r.signatureLine!,
        runProps(),
        context.imageMap.get(r.id),
      ),
    text: (): string => {
      if (run.noteSeparator) {
        return `<w:r>${runProps()}<w:${run.noteSeparator}/></w:r>`;
      }
      return asText();
    },
  });

  const wrappedXml = run.directionWrapper
    ? `<w:${run.directionWrapper.kind} w:val="${run.directionWrapper.val}">${generatedXml}</w:${run.directionWrapper.kind}>`
    : generatedXml;
  return mergeRunOoxmlSourceIntoGeneratedXml(run, wrappedXml);
}

export function serializeRunWithRelationships(
  run: EditorTextRun,
  context: DocContext,
  paragraphStyleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  serializeBlocksXml: SerializeBlocksXml,
): string {
  let runXml = serializeRun(
    run,
    context,
    paragraphStyleId,
    styles,
    serializeBlocksXml,
  );
  if (run.revisionRangeMarker) {
    return runXml;
  }
  if (run.revision?.type === "delete") {
    runXml = serializeDeletionRunContent(runXml);
  }

  const href = run.styles?.link;
  const linkedXml = href
    ? wrapRunWithHyperlink(runXml, href, context, {
        tooltip: run.styles?.linkTooltip,
        history: run.styles?.linkHistory,
        docLocation: run.styles?.linkDocLocation,
      })
    : runXml;
  return run.revision
    ? serializeRunRevisionWrapper(linkedXml, run.revision)
    : linkedXml;
}
