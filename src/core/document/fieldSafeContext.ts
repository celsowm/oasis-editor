import type { EditorParagraphNode, EditorSection } from "@/core/model.js";
import type { FieldStoryGraph } from "./fieldStoryGraph.js";

/** Validated single-section context shared by safe field/index authoring commands. */
export interface SafeFieldContext {
  sections: EditorSection[];
  index: number;
  section: EditorSection;
  paragraphs: EditorParagraphNode[];
  at: number;
  p: EditorParagraphNode;
  graph: FieldStoryGraph;
}
