import type { EditorSdtPr } from "@/core/model.js";
import { formatTemporalPicture } from "@/core/format/temporalFieldFormat.js";

function projectDate(
  properties: EditorSdtPr,
  value: string,
): { display: string; fullDate: string } | null {
  const subtype = properties.subtype;
  if (
    subtype?.kind !== "date" ||
    !["date", "dateTime", "text"].includes(
      subtype.storeMappedDataAs ?? "text",
    ) ||
    (subtype.calendar &&
      !["gregorian", "gregorianUs"].includes(subtype.calendar)) ||
    (subtype.lid && !["en-US", "pt-BR"].includes(subtype.lid))
  )
    return null;
  const locale = subtype.lid === "pt-BR" ? "pt-BR" : "en-US";
  const picture =
    subtype.dateFormat ?? (locale === "pt-BR" ? "dd/MM/yyyy" : "M/d/yyyy");
  let input = value;
  let parsedText = false;
  if (
    (subtype.storeMappedDataAs ?? "text") === "text" &&
    !/^\d{4}-\d{2}-\d{2}/.test(value)
  ) {
    const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (
      !parts ||
      !["M/d/yyyy", "MM/dd/yyyy", "d/M/yyyy", "dd/MM/yyyy"].includes(picture)
    )
      return null;
    const dayFirst = picture.startsWith("d");
    const month = dayFirst ? parts[2]! : parts[1]!;
    const day = dayFirst ? parts[1]! : parts[2]!;
    input = `${parts[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    parsedText = true;
  }
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(
      input,
    );
  if (!match) return null;
  const year = Number(match[1]),
    month = Number(match[2]),
    day = Number(match[3]);
  const calendar = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (
    !Number.isFinite(calendar.getTime()) ||
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() + 1 !== month ||
    calendar.getUTCDate() !== day
  )
    return null;
  const fullDate = input.length === 10 ? `${input}T00:00:00Z` : input;
  const epoch = Date.parse(fullDate);
  if (!Number.isFinite(epoch)) return null;
  const display = formatTemporalPicture(epoch, picture, {
    locale,
    timeZone: "UTC",
  });
  return display === undefined || (parsedText && display !== value)
    ? null
    : { display, fullDate };
}

/** Return the data-store value represented by a control, or null if unknown. */
export function contentControlStoredValue(
  properties: EditorSdtPr,
  display: string,
): string | null {
  const subtype = properties.subtype;
  switch (subtype?.kind) {
    case "text":
      return display;
    case "checkbox":
      return subtype.checked ? "1" : "0";
    case "date": {
      if (!subtype.fullDate) return null;
      const projection = projectDate(properties, subtype.fullDate);
      if (!projection || projection.display !== display) return null;
      if (subtype.storeMappedDataAs === "date")
        return subtype.fullDate.slice(0, 10);
      return subtype.storeMappedDataAs === "dateTime"
        ? subtype.fullDate
        : display;
    }
    case "comboBox":
    case "dropDownList": {
      const matches = (subtype.listItems ?? []).filter(
        (item) => (item.displayText ?? item.value ?? "") === display,
      );
      const selected = matches.filter(
        (item) =>
          (item.value ?? item.displayText ?? "") === subtype.lastSelectedValue,
      );
      if (selected.length === 1) return subtype.lastSelectedValue!;
      if (matches.length === 1)
        return matches[0]!.value ?? matches[0]!.displayText ?? "";
      if (matches.length === 0 && subtype.kind === "comboBox") return display;
      return null;
    }
    default:
      return null;
  }
}

/** Project a supported XML value into the control's display and metadata. */
export function contentControlValueFromStore(
  properties: EditorSdtPr,
  value: string,
): { display: string; properties: EditorSdtPr } | null {
  const subtype = properties.subtype;
  if (
    /[\r\t]/.test(value) ||
    (value.includes("\n") && !(subtype?.kind === "text" && subtype.multiline))
  )
    return null;
  switch (subtype?.kind) {
    case "text":
      return { display: value, properties };
    case "checkbox": {
      if (!["0", "1", "false", "true"].includes(value)) return null;
      const checked = value === "1" || value === "true";
      const glyph = checked
        ? subtype.checkedStateChar
        : subtype.uncheckedStateChar;
      if (glyph !== undefined && !/^[0-9a-f]{1,6}$/i.test(glyph)) return null;
      const code =
        glyph === undefined
          ? checked
            ? 0x2612
            : 0x2610
          : Number.parseInt(glyph, 16);
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
      return {
        display: String.fromCodePoint(code),
        properties: {
          ...properties,
          ...(properties.showingPlcHdr ? { showingPlcHdr: false } : {}),
          subtype: { ...subtype, checked },
        },
      };
    }
    case "date": {
      const projection = projectDate(properties, value);
      return projection
        ? {
            display: projection.display,
            properties: {
              ...properties,
              ...(properties.showingPlcHdr ? { showingPlcHdr: false } : {}),
              subtype: { ...subtype, fullDate: projection.fullDate },
            },
          }
        : null;
    }
    case "comboBox":
    case "dropDownList": {
      const matches = (subtype.listItems ?? []).filter(
        (item) => (item.value ?? item.displayText ?? "") === value,
      );
      if (
        matches.length > 1 ||
        (!matches.length && subtype.kind === "dropDownList")
      )
        return null;
      return {
        display: matches[0]?.displayText ?? matches[0]?.value ?? value,
        properties: {
          ...properties,
          ...(properties.showingPlcHdr ? { showingPlcHdr: false } : {}),
          subtype: { ...subtype, lastSelectedValue: value },
        },
      };
    }
    default:
      return null;
  }
}
