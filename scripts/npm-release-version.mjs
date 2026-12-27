#!/usr/bin/env node
/**
 * Choose the next stable npm release version from three independent facts:
 * the registry read (which may lag behind a publish), the remote release
 * tags (pushed only after npm accepts a publish), and package.json.
 *
 * The current package version is only reused as a pending release when it is
 * newer than every published/tagged version AND has neither a registry entry
 * nor a release tag. If the registry read is stale but the current version's
 * tag already exists, the release is complete and we must bump past it.
 */
import { readFileSync } from "node:fs";

const STABLE_VERSION = /^\d+\.\d+\.\d+$/;

function parseStableVersions(values) {
  const list = Array.isArray(values) ? values : values == null ? [] : [values];
  return [
    ...new Set(
      list.filter((v) => typeof v === "string" && STABLE_VERSION.test(v)),
    ),
  ];
}

function compareStable(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function nextPatch(version) {
  const next = version.split(".").map(Number);
  next[2] += 1;
  return next.join(".");
}

export function selectReleaseVersion({
  packageVersion,
  registryVersions,
  registryUnavailable = false,
  taggedVersions = [],
}) {
  if (!STABLE_VERSION.test(packageVersion)) {
    throw new Error(`Package version is not stable semver: ${packageVersion}`);
  }
  const tags = parseStableVersions(taggedVersions);
  const published = registryUnavailable
    ? null
    : parseStableVersions(registryVersions);

  if (registryUnavailable && tags.length === 0) {
    // First publish with no registry visibility and no prior tags.
    return { version: packageVersion, mode: "initial" };
  }
  if (registryUnavailable) {
    throw new Error(
      "npm registry versions are unavailable while release tags exist; refusing to guess a version",
    );
  }
  if (!published?.length && tags.length === 0) {
    return { version: packageVersion, mode: "initial" };
  }

  const known = [...new Set([...(published ?? []), ...tags])].sort(
    compareStable,
  );
  const latest = known.at(-1);
  if (!latest) {
    return { version: packageVersion, mode: "initial" };
  }
  const currentIsKnown = known.includes(packageVersion);
  if (!currentIsKnown && compareStable(packageVersion, latest) > 0) {
    return { version: packageVersion, mode: "resume-pending" };
  }
  const next = nextPatch(latest);
  return {
    version: next,
    mode: "bump",
  };
}

function main() {
  const registryFile = process.argv[2];
  if (!registryFile) {
    throw new Error("usage: npm-release-version.mjs <registry-json-file>");
  }
  const registryUnavailable = process.env.REGISTRY_OK !== "1";
  let registryVersions = [];
  if (!registryUnavailable) {
    registryVersions = JSON.parse(readFileSync(registryFile, "utf8"));
  }
  const taggedVersions = (process.env.RELEASE_TAGS ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const decision = selectReleaseVersion({
    packageVersion: process.env.RELEASE_PACKAGE_VERSION ?? "",
    registryVersions,
    registryUnavailable,
    taggedVersions,
  });
  process.stdout.write(`${decision.version} ${decision.mode}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
