import { describe, expect, it } from "vitest";
import {
  contentControlStoredValue,
  contentControlValueFromStore,
} from "@/core/document/contentControlValues.js";

describe("date content-control values", () => {
  it("formats supported dateTime values and retains their stored representation", () => {
    const properties = {
      subtype: {
        kind: "date" as const,
        lid: "pt-BR",
        dateFormat: "dd/MM/yyyy",
        storeMappedDataAs: "dateTime",
      },
    };
    const projected = contentControlValueFromStore(
      properties,
      "2025-07-08T14:30:00Z",
    )!;
    expect(projected.display).toBe("08/07/2025");
    expect(
      contentControlStoredValue(projected.properties, projected.display),
    ).toBe("2025-07-08T14:30:00Z");
    expect(
      contentControlStoredValue(projected.properties, "unrelated"),
    ).toBeNull();
  });
  it("rejects invalid dates and unimplemented mappings or pictures", () => {
    const date = {
      subtype: {
        kind: "date" as const,
        storeMappedDataAs: "date",
        dateFormat: "MM/dd/yyyy",
      },
    };
    expect(contentControlValueFromStore(date, "2025-02-29")).toBeNull();
    expect(
      contentControlValueFromStore(
        { subtype: { ...date.subtype, storeMappedDataAs: "unknown" } },
        "2025-01-01",
      ),
    ).toBeNull();
    expect(
      contentControlValueFromStore(
        { subtype: { ...date.subtype, dateFormat: "qqq" } },
        "2025-01-01",
      ),
    ).toBeNull();
  });

  it("formats locale calendars, era names and arbitrary date pictures", () => {
    const japanese = {
      subtype: {
        kind: "date" as const,
        lid: "ja-JP",
        calendar: "japan",
        dateFormat: "gggg yyyy/MM/dd",
        storeMappedDataAs: "date",
      },
    };
    const projected = contentControlValueFromStore(
      japanese,
      "2025-07-08",
    )!;
    expect(projected.display).toBe("令和 0007/07/08");
    expect(
      contentControlStoredValue(projected.properties, projected.display),
    ).toBe("2025-07-08");

    const german = {
      subtype: {
        kind: "date" as const,
        lid: "de-DE",
        dateFormat: "dd.MM.yyyy",
      },
    };
    const parsed = contentControlValueFromStore(german, "08.07.2025")!;
    expect(parsed.display).toBe("08.07.2025");
    expect(parsed.properties.subtype).toMatchObject({
      fullDate: "2025-07-08T00:00:00Z",
    });
    expect(contentControlValueFromStore(german, "31.02.2025")).toBeNull();

    const hebrew = {
      subtype: {
        kind: "date" as const,
        lid: "he-IL",
        calendar: "hebrew",
        dateFormat: "dd/MM/yyyy",
        storeMappedDataAs: "date",
      },
    };
    const hebrewProjected = contentControlValueFromStore(
      hebrew,
      "2025-07-08",
    )!;
    expect(hebrewProjected.display).toContain("5785");
    expect(hebrewProjected.display).not.toBe("2025-07-08");
    expect(
      contentControlStoredValue(
        hebrewProjected.properties,
        hebrewProjected.display,
      ),
    ).toBe("2025-07-08");
    expect(
      contentControlValueFromStore(
        { subtype: { ...hebrew.subtype, calendar: "unknown" } },
        "2025-07-08",
      ),
    ).toBeNull();
  });

  it.each([undefined, "text"])(
    "maps display text without translation when storage is %s",
    (mapping) => {
      const properties = {
        subtype: {
          kind: "date" as const,
          dateFormat: "MM/dd/yyyy",
          storeMappedDataAs: mapping,
        },
      };
      const projected = contentControlValueFromStore(properties, "02/28/2025")!;
      expect(projected.display).toBe("02/28/2025");
      expect(projected.properties.subtype).toMatchObject({
        fullDate: "2025-02-28T00:00:00Z",
      });
      expect(
        contentControlStoredValue(projected.properties, projected.display),
      ).toBe("02/28/2025");
      expect(contentControlValueFromStore(properties, "02/30/2025")).toBeNull();
    },
  );
});
