import type { EditorRubyData } from "@/core/model.js";

export function cloneRubyData(ruby: EditorRubyData): EditorRubyData {
  return {
    ruby: ruby.ruby,
    align: ruby.align,
    size: ruby.size,
    raise: ruby.raise,
    baseSize: ruby.baseSize,
    lang: ruby.lang,
    styles: ruby.styles ? structuredClone(ruby.styles) : undefined,
    baseRuns: ruby.baseRuns?.map((run) => ({
      ...run,
      styles: run.styles ? structuredClone(run.styles) : undefined,
    })),
    readingRuns: ruby.readingRuns?.map((run) => ({
      ...run,
      styles: run.styles ? structuredClone(run.styles) : undefined,
    })),
    restricted: ruby.restricted,
  };
}
