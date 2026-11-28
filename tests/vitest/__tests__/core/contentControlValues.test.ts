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
        { subtype: { ...date.subtype, dateFormat: "gggg" } },
        "2025-01-01",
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
