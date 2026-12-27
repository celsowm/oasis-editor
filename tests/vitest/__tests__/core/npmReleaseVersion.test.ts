import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain ESM workflow helper has no TypeScript declarations.
import { selectReleaseVersion } from "../../../../scripts/npm-release-version.mjs";

describe("npm release version selection", () => {
  it("bumps past the current version when its tag already exists even if the registry read is stale", () => {
    // The real incident: npm's read API still returned 0.0.558 while the
    // release tag v0.0.559 had already been pushed after npm accepted it.
    expect(
      selectReleaseVersion({
        packageVersion: "0.0.559",
        registryVersions: ["0.0.558"],
        taggedVersions: ["0.0.558", "0.0.559"],
      }),
    ).toEqual({ version: "0.0.560", mode: "bump" });
  });

  it("reuses the current version only when it is newer than every published and tagged version", () => {
    expect(
      selectReleaseVersion({
        packageVersion: "0.0.559",
        registryVersions: ["0.0.558"],
        taggedVersions: ["0.0.558"],
      }),
    ).toEqual({ version: "0.0.559", mode: "resume-pending" });
  });

  it("bumps past the highest registry or tag version when package.json lags behind", () => {
    expect(
      selectReleaseVersion({
        packageVersion: "0.0.559",
        registryVersions: ["0.0.558", "0.0.560"],
        taggedVersions: ["0.0.561"],
      }),
    ).toEqual({ version: "0.0.562", mode: "bump" });
  });

  it("keeps the initial publish path when nothing is published or tagged", () => {
    expect(
      selectReleaseVersion({
        packageVersion: "0.1.0",
        registryVersions: [],
        taggedVersions: [],
      }),
    ).toEqual({ version: "0.1.0", mode: "initial" });
    expect(
      selectReleaseVersion({
        packageVersion: "0.1.0",
        registryVersions: [],
        registryUnavailable: true,
        taggedVersions: [],
      }),
    ).toEqual({ version: "0.1.0", mode: "initial" });
  });

  it("refuses to guess when the registry is unavailable but release tags exist", () => {
    expect(() =>
      selectReleaseVersion({
        packageVersion: "0.0.559",
        registryVersions: [],
        registryUnavailable: true,
        taggedVersions: ["0.0.559"],
      }),
    ).toThrow(/refusing to guess/i);
  });
});
