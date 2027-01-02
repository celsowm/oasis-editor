import type {
  EditorLayoutPage,
  EditorPageSettings,
  EditorSection,
} from "@/core/model.js";
import { getPageBodyTop, getPageContentWidth } from "@/core/model.js";

export function sectionBodyMode(
  section: EditorSection,
): NonNullable<EditorLayoutPage["bodyFlow"]>["mode"] | undefined {
  if (section.textDirection === "btLr" || section.textDirection === "tbLrV")
    return "rotate-ccw";
  if (section.textDirection === "tbRl" || section.textDirection === "tbRlV")
    return "rotate-cw";
  return undefined;
}

/** Lay out the main story on the turned sheet. Its line width is the physical
 * distance between the header and footer, and its depth is the usable width. */
export function sectionBodySettings(
  section: EditorSection,
  metrics: { bodyTop: number; bodyBottom: number },
): EditorPageSettings {
  const settings = section.pageSettings;
  const mode = sectionBodyMode(section);
  if (!mode) return settings;
  const { margins, width, height } = settings;
  const clockwise = mode === "rotate-cw";
  const left = margins.left + margins.gutter;
  const bottom = height - metrics.bodyBottom;
  return {
    ...settings,
    width: height,
    height: width,
    orientation: settings.orientation === "portrait" ? "landscape" : "portrait",
    margins: {
      top: clockwise ? margins.right : left,
      bottom: clockwise ? left : margins.right,
      left: clockwise ? metrics.bodyTop : bottom,
      right: clockwise ? bottom : metrics.bodyTop,
      gutter: 0,
      header: 0,
      footer: 0,
    },
  };
}

export function pageBodyLayout(page: EditorLayoutPage): {
  settings: EditorPageSettings;
  top: number;
  left: number;
  width: number;
} {
  const settings = page.bodyFlow?.pageSettings ?? page.pageSettings;
  return {
    settings,
    top: page.bodyFlow?.top ?? page.bodyTop ?? getPageBodyTop(settings),
    left: settings.margins.left + settings.margins.gutter,
    width: getPageContentWidth(settings),
  };
}
