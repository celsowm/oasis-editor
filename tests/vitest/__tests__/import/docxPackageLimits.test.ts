import { describe, expect, it } from "vitest";
import {
  assertDocxPackageLimits,
  DOCX_PACKAGE_LIMITS,
} from "@/ooxml/opc/packageLimits.js";

function fakeZip(entries: Array<{ name: string; size?: number; dir?: boolean }>) {
  const files: Record<string, unknown> = {};
  for (const entry of entries) {
    files[entry.name] = {
      name: entry.name,
      dir: entry.dir,
      _data: entry.size !== undefined ? { uncompressedSize: entry.size } : {},
    };
  }
  return { files } as unknown as Parameters<typeof assertDocxPackageLimits>[0];
}

describe("DOCX package resource limits", () => {
  it("accepts an ordinary bounded package", () => {
    expect(() =>
      assertDocxPackageLimits(
        fakeZip([
          { name: "[Content_Types].xml", size: 500 },
          { name: "word/", dir: true },
          { name: "word/document.xml", size: 2000 },
        ]),
      ),
    ).not.toThrow();
  });

  it("rejects entry count, unsafe paths and oversized parts", () => {
    expect(() =>
      assertDocxPackageLimits(
        fakeZip(
          Array.from(
            { length: DOCX_PACKAGE_LIMITS.maxEntries + 1 },
            (_, index) => ({ name: `word/part${index}.xml`, size: 1 }),
          ),
        ),
      ),
    ).toThrow(/entry limit/);
    for (const name of [
      "/word/document.xml",
      "word/../secret.xml",
      `${"a".repeat(DOCX_PACKAGE_LIMITS.maxPathLength)}.xml`,
    ]) {
      expect(() => assertDocxPackageLimits(fakeZip([{ name, size: 1 }]))).toThrow(
        /unsafe part path/,
      );
    }
    expect(() =>
      assertDocxPackageLimits(
        fakeZip([
          {
            name: "word/document.xml",
            size: DOCX_PACKAGE_LIMITS.maxPartBytes + 1,
          },
        ]),
      ),
    ).toThrow(/part size limit/);
    expect(() =>
      assertDocxPackageLimits(
        fakeZip(
          Array.from({ length: 5 }, (_, index) => ({
            name: `word/part${index}.xml`,
            size: DOCX_PACKAGE_LIMITS.maxPartBytes,
          })),
        ),
      ),
    ).toThrow(/total uncompressed size limit/);
  });
});
