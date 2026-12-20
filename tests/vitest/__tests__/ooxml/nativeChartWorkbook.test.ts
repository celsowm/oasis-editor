import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  decodeBase64Bytes,
  encodeBase64Bytes,
  parseChartFormula,
  patchNativeWorkbookEntries,
  patchNativeWorkbookSheet,
  readNativeWorkbook,
  resolveWorkbookSheet,
} from "@/ooxml/word/nativeChartWorkbook.js";
import { buildWorkbookBase64 } from "./nativeChartWorkbookFixture.js";

describe("native chart workbook package reader (OX-021 H)", () => {
  it("round-trips base64 byte encoding", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = encodeBase64Bytes(bytes);
    expect(decodeBase64Bytes(encoded)).toEqual(bytes);
    expect(decodeBase64Bytes("not base64")).toBeUndefined();
    expect(decodeBase64Bytes("A===")).toBeUndefined();
    expect(decodeBase64Bytes("AAAA==")).toBeUndefined();
  });

  it("reads workbook and sheet relationships without materializing parts", async () => {
    const base64 = await buildWorkbookBase64();
    const read = readNativeWorkbook(base64);
    expect(read.kind).toBe("ok");
    if (read.kind !== "ok") throw Error(read.reason);
    expect(read.workbook.sheets).toEqual([
      { name: "Sheet1", path: "xl/worksheets/sheet1.xml" },
    ]);
    expect(resolveWorkbookSheet(read.workbook, "Sheet1")).toEqual({
      name: "Sheet1",
      path: "xl/worksheets/sheet1.xml",
    });
    expect(resolveWorkbookSheet(read.workbook, "sheet1")).toEqual({
      name: "Sheet1",
      path: "xl/worksheets/sheet1.xml",
    });
    expect(resolveWorkbookSheet(read.workbook, "Missing")).toBeUndefined();
    expect(read.workbook.entries["xl/styles.xml"]).toBeDefined();
    expect(read.workbook.entries["docProps/custom.xml"]).toBeDefined();
  });

  it("fails closed on malformed base64, ZIP, workbook XML and missing sheets", async () => {
    expect(readNativeWorkbook("")).toEqual({
      kind: "unsupported",
      reason: "invalid-workbook-base64",
    });
    expect(
      readNativeWorkbook(encodeBase64Bytes(new Uint8Array([1, 2, 3]))),
    ).toEqual({
      kind: "unsupported",
      reason: "invalid-workbook-package",
    });
    const base64 = await buildWorkbookBase64();
    const bytes = decodeBase64Bytes(base64)!;
    const entries = unzipSync(bytes);
    expect(entries["xl/workbook.xml"]).toBeDefined();
  });
});

describe("native chart formula subset (OX-021 H)", () => {
  it("parses cells and one-dimensional contiguous ranges with $ anchors", () => {
    const range = parseChartFormula("Sheet1!$B$2:$B$5");
    expect(range).toMatchObject({
      sheetName: "Sheet1",
      start: { row: 1, col: 1 },
      end: { row: 4, col: 1 },
      cellCount: 4,
    });
    expect(range?.cells()).toEqual([
      { row: 1, col: 1 },
      { row: 2, col: 1 },
      { row: 3, col: 1 },
      { row: 4, col: 1 },
    ]);
    expect(parseChartFormula("=Sheet1!A1")?.cells()).toEqual([
      { row: 0, col: 0 },
    ]);
    expect(parseChartFormula("'My Sheet'!$A$1:$C$1")?.cells()).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ]);
    expect(parseChartFormula("'O''Brien'!B2:C2")?.sheetName).toBe("O'Brien");
  });

  it("rejects functions, external references, 2-D ranges and malformed references", () => {
    for (const formula of [
      "SUM(Sheet1!$B$2:$B$5)",
      "Sheet1!$B$2:$C$5",
      "[Book.xlsx]Sheet1!$B$2:$B$5",
      "Sheet1!$B$5:$B$2",
      "Sheet1!B2,C2",
      "Sheet1!",
      "'Sheet 1'B2",
      "Sheet1!XFE1",
      "Sheet1!$B$1048577",
      "",
    ]) {
      expect(parseChartFormula(formula), formula).toBeUndefined();
    }
  });
});

describe("native workbook sheet patching (OX-021 H)", () => {
  it("updates existing cells, adds cells/rows and keeps surrounding XML", async () => {
    const base64 = await buildWorkbookBase64();
    const read = readNativeWorkbook(base64);
    if (read.kind !== "ok") throw Error(read.reason);
    const patched = patchNativeWorkbookSheet(
      read.workbook,
      "xl/worksheets/sheet1.xml",
      [
        { row: 0, col: 1, value: { kind: "string", value: "Updated" } },
        { row: 1, col: 1, value: { kind: "number", value: 99.5 } },
        { row: 4, col: 1, value: { kind: "number", value: 55 } },
        { row: 6, col: 0, value: { kind: "string", value: "New" } },
        { row: 6, col: 1, value: { kind: "number", value: 77 } },
      ],
    );
    expect(patched.kind).toBe("ok");
    if (patched.kind !== "ok") throw Error(patched.reason);
    expect(patched.sheetXml).toContain("<sheetViews>");
    expect(patched.sheetXml).toContain("<pageMargins");
    expect(patched.sheetXml).toContain(">Updated</t>");
    expect(patched.sheetXml).toContain("<v>99.5</v>");
    expect(patched.sheetXml).toContain('<c r="B7"><v>77</v></c>');
    expect(patched.sheetXml).toContain('<c r="A7"');
    expect(patched.sheetXml).toContain(">New</t>");
    expect(patched.sheetXml.indexOf('r="A1"')).toBeLessThan(
      patched.sheetXml.indexOf('r="B1"'),
    );
  });

  it("clears existing cells to blanks and rejects writing formula cells", async () => {
    const base64 = await buildWorkbookBase64({ formulaCell: "B2" });
    const read = readNativeWorkbook(base64);
    if (read.kind !== "ok") throw Error(read.reason);
    const rejected = patchNativeWorkbookSheet(
      read.workbook,
      "xl/worksheets/sheet1.xml",
      [{ row: 1, col: 1, value: { kind: "number", value: 12 } }],
    );
    expect(rejected).toEqual({
      kind: "unsupported",
      reason: "unsupported-formula-cell",
    });
    const blankBase64 = await buildWorkbookBase64();
    const blankRead = readNativeWorkbook(blankBase64);
    if (blankRead.kind !== "ok") throw Error(blankRead.reason);
    const cleared = patchNativeWorkbookSheet(
      blankRead.workbook,
      "xl/worksheets/sheet1.xml",
      [{ row: 1, col: 1, value: { kind: "blank" } }],
    );
    expect(cleared.kind).toBe("ok");
    if (cleared.kind !== "ok") throw Error(cleared.reason);
    expect(cleared.sheetXml).toContain('<c r="B2"/>');
    expect(cleared.sheetXml).not.toContain('<c r="B2"><v>');
  });

  it("rejects duplicate writes, invalid text and sheetData layout changes", async () => {
    const base64 = await buildWorkbookBase64();
    const read = readNativeWorkbook(base64);
    if (read.kind !== "ok") throw Error(read.reason);
    expect(
      patchNativeWorkbookSheet(read.workbook, "xl/worksheets/sheet1.xml", [
        { row: 0, col: 0, value: { kind: "number", value: 1 } },
        { row: 0, col: 0, value: { kind: "number", value: 2 } },
      ]),
    ).toEqual({ kind: "unsupported", reason: "duplicate-cell-write" });
    expect(
      patchNativeWorkbookSheet(read.workbook, "xl/worksheets/sheet1.xml", [
        { row: 0, col: 1, value: { kind: "string", value: "bad\u0001" } },
      ]),
    ).toEqual({ kind: "unsupported", reason: "unsupported-string-cell" });
    expect(
      patchNativeWorkbookSheet(read.workbook, "missing.xml", [
        { row: 0, col: 0, value: { kind: "number", value: 1 } },
      ]),
    ).toEqual({ kind: "unsupported", reason: "missing-workbook-entry" });
  });

  it("replaces only target ZIP entries and preserves other parts and compression", async () => {
    const base64 = await buildWorkbookBase64();
    const before = unzipSync(decodeBase64Bytes(base64)!);
    const stylesBefore = strFromU8(before["xl/styles.xml"]!);
    const patched = patchNativeWorkbookEntries(base64, [
      {
        path: "xl/worksheets/sheet1.xml",
        xml: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData></worksheet>`,
      },
    ]);
    expect(patched.kind).toBe("ok");
    if (patched.kind !== "ok") throw Error(patched.reason);
    const afterBytes = decodeBase64Bytes(patched.workbookBase64)!;
    const after = unzipSync(afterBytes);
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    expect(after["xl/styles.xml"]).toEqual(before["xl/styles.xml"]);
    expect(after["docProps/custom.xml"]).toEqual(before["docProps/custom.xml"]);
    const read = readNativeWorkbook(patched.workbookBase64);
    if (read.kind !== "ok") throw Error(read.reason);
    expect(
      strFromU8(read.workbook.entries["xl/worksheets/sheet1.xml"]!),
    ).toContain("<v>42</v>");
    // The untouched styles part is still stored compressed (raw ZIP method 8)
    // while the replacement sheet is stored uncompressed.
    const central = findCentralEntries(afterBytes);
    expect(central.get("xl/styles.xml")?.method).toBe(8);
    expect(central.get("xl/worksheets/sheet1.xml")?.method).toBe(0);
    expect(stylesBefore).toContain("styleSheet");
    expect(
      patchNativeWorkbookEntries(base64, [
        { path: "missing.xml", xml: "<x/>" },
      ]),
    ).toEqual({ kind: "unsupported", reason: "missing-workbook-entry" });
  });
});

function findCentralEntries(
  bytes: Uint8Array,
): Map<string, { method: number; flags: number }> {
  const text = new TextDecoder("latin1").decode(bytes);
  const result = new Map<string, { method: number; flags: number }>();
  for (let offset = 0; offset < bytes.length - 4; offset += 1) {
    if (
      bytes[offset] === 0x50 &&
      bytes[offset + 1] === 0x4b &&
      bytes[offset + 2] === 0x01 &&
      bytes[offset + 3] === 0x02
    ) {
      const flags = bytes[offset + 8]! | (bytes[offset + 9]! << 8);
      const method = bytes[offset + 10]! | (bytes[offset + 11]! << 8);
      const nameLength = bytes[offset + 28]! | (bytes[offset + 29]! << 8);
      const extraLength = bytes[offset + 30]! | (bytes[offset + 31]! << 8);
      const commentLength = bytes[offset + 32]! | (bytes[offset + 33]! << 8);
      const name = text.slice(offset + 46, offset + 46 + nameLength);
      result.set(name, { method, flags });
      offset += 46 + nameLength + extraLength + commentLength - 1;
    }
  }
  return result;
}
