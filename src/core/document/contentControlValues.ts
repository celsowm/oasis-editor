import type { EditorSdtPr } from "@/core/model.js";
import {
  formatTemporalPicture,
  resolveTemporalCalendar,
  supportsTemporalPicture,
} from "@/core/format/temporalFieldFormat.js";

const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/;

function defaultDatePicture(locale: string): string {
  if (locale === "en-US") return "M/d/yyyy";
  if (locale === "pt-BR") return "dd/MM/yyyy";
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: "UTC",
      calendar: "gregory",
    }).formatToParts(new Date(0));
    const picture = parts
      .map((part) => {
        if (part.type === "year") return "yyyy";
        if (part.type === "month") return "MM";
        if (part.type === "day") return "dd";
        return part.value;
      })
      .join("");
    return supportsTemporalPicture(picture) ? picture : "M/d/yyyy";
  } catch {
    return "M/d/yyyy";
  }
}

/** Parse a numeric Gregorian date picture back to ISO (`yyyy-MM-dd`). */
function parseDateText(value: string, picture: string): string | null {
  const tokens = ["yyyy", "yy", "MM", "M", "dd", "d"] as const;
  const regexParts: string[] = [];
  const captureTokens: string[] = [];
  for (let index = 0; index < picture.length;) {
    const ch = picture[index]!;
    if (ch === "'") {
      const end = picture.indexOf("'", index + 1);
      if (end < 0) return null;
      regexParts.push(
        picture.slice(index + 1, end).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      );
      index = end + 1;
      continue;
    }
    const token = tokens.find((candidate) =>
      picture.startsWith(candidate, index),
    );
    if (!token) {
      regexParts.push(ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      index += 1;
      continue;
    }
    index += token.length;
    captureTokens.push(token);
    regexParts.push(
      token === "d" || token === "M"
        ? "(\\d{1,2})"
        : token === "dd" || token === "MM"
          ? "(\\d{2})"
          : token === "yyyy"
            ? "(\\d{4})"
            : "(\\d{2})",
    );
  }
  const dayToken = captureTokens.find((token) => token.startsWith("d"));
  const monthToken = captureTokens.find((token) => token.startsWith("M"));
  const yearToken = captureTokens.find((token) => token.startsWith("y"));
  if (!dayToken || !monthToken || !yearToken) return null;
  if (
    captureTokens.filter((token) => token.startsWith("d")).length !== 1 ||
    captureTokens.filter((token) => token.startsWith("M")).length !== 1 ||
    captureTokens.filter((token) => token.startsWith("y")).length !== 1
  )
    return null;
  const match = new RegExp(`^${regexParts.join("")}$`).exec(value.trim());
  if (!match) return null;
  const captures: Record<string, string> = {};
  captureTokens.forEach((token, index) => {
    const raw = match[index + 1];
    if (raw === undefined) return;
    const key = token.startsWith("d") ? "d" : token.startsWith("M") ? "M" : "y";
    captures[key] =
      token === "yy"
        ? `20${raw}`
        : token === "yyyy"
          ? raw
          : raw.padStart(2, "0");
  });
  if (!captures.d || !captures.M || !captures.y) return null;
  const iso = `${captures.y}-${captures.M}-${captures.d}`;
  return ISO_DATE.test(iso) ? iso : null;
}

function projectDate(
  properties: EditorSdtPr,
  value: string,
): { display: string; fullDate: string } | null {
  const subtype = properties.subtype;
  if (
    subtype?.kind !== "date" ||
    !["date", "dateTime", "text"].includes(subtype.storeMappedDataAs ?? "text")
  )
    return null;
  const calendarName = subtype.calendar ?? "gregorian";
  const intlCalendar = resolveTemporalCalendar(calendarName);
  if (!intlCalendar) return null;
  const locale = subtype.lid ?? "en-US";
  try {
    new Intl.DateTimeFormat(locale);
  } catch {
    return null;
  }
  const picture = subtype.dateFormat ?? defaultDatePicture(locale);
  if (!supportsTemporalPicture(picture)) return null;
  let input = value;
  let parsedText = false;
  if (
    (subtype.storeMappedDataAs ?? "text") === "text" &&
    !ISO_DATE.test(value)
  ) {
    if (intlCalendar !== "gregory") return null;
    const parsed = parseDateText(value, picture);
    if (!parsed) return null;
    input = parsed;
    parsedText = true;
  }
  const match = ISO_DATE.exec(input);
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
    calendar: calendarName,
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
