import { describe, expect, it } from "vitest";
import { parseSettings } from "@/import/docx/settings.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const settingsXml = (compat: string): string =>
  `<w:settings xmlns:w="${W}"><w:compat>${compat}</w:compat></w:settings>`;

describe("docx compatibilityMode", () => {
  it("reads the Word compatibility mode from w:compatSetting", () => {
    const settings = parseSettings(
      settingsXml(
        '<w:compatSetting w:name="overrideTableStyleFontSizeAndJustification" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/>' +
          '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>',
      ),
    );
    expect(settings.compatibilityMode).toBe(15);
  });

  it("leaves it unset when the file does not say (legacy layout)", () => {
    expect(parseSettings(settingsXml("")).compatibilityMode).toBeUndefined();
    expect(parseSettings(null).compatibilityMode).toBeUndefined();
  });
});
