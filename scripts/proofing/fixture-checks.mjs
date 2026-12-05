/**
 * Shared fixture expectations for the Node/WASM, native differential and browser
 * harness checks. Kept dependency-free so the browser harness and Node scripts
 * apply exactly the same rules.
 */

export function parseJson(label, value) {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`${label}: invalid JSON: ${error.message}\n${String(value).slice(0, 500)}`);
  }
}

export function issueTexts(request, response) {
  const text = request.text;
  return (response.issues ?? []).map((issue) => text.slice(issue.start, issue.end));
}

export function checkErrorExpectations(caseName, response, expect) {
  if (typeof expect.errorCode !== "string") return false;
  if (response.ok !== false) {
    throw new Error(`${caseName}: expected error ${expect.errorCode}, got ok response`);
  }
  if (response.error?.code !== expect.errorCode) {
    throw new Error(`${caseName}: error code ${response.error?.code} != ${expect.errorCode}`);
  }
  return true;
}

export function checkExpectations(caseName, request, response, expect) {
  const failures = [];
  if (Array.isArray(expect.issueKinds)) {
    const actual = (response.issues ?? []).map((issue) => issue.kind);
    if (JSON.stringify(actual) !== JSON.stringify(expect.issueKinds)) {
      failures.push(`issue kinds ${JSON.stringify(actual)} != ${JSON.stringify(expect.issueKinds)}`);
    }
  }
  if (Array.isArray(expect.issueRanges)) {
    const actual = (response.issues ?? []).map((issue) => [issue.start, issue.end]);
    if (JSON.stringify(actual) !== JSON.stringify(expect.issueRanges)) {
      failures.push(`issue ranges ${JSON.stringify(actual)} != ${JSON.stringify(expect.issueRanges)}`);
    }
  }
  if (expect.status && response.status !== expect.status) {
    failures.push(`status ${response.status} != ${expect.status}`);
  }
  if (typeof expect.issueCount === "number" && response.issues.length !== expect.issueCount) {
    failures.push(
      `issue count ${response.issues.length} != ${expect.issueCount}; got ${JSON.stringify(issueTexts(request, response))}`,
    );
  }
  if (Array.isArray(expect.issueTexts)) {
    const actual = issueTexts(request, response);
    if (JSON.stringify(actual) !== JSON.stringify(expect.issueTexts)) {
      failures.push(`issue texts ${JSON.stringify(actual)} != ${JSON.stringify(expect.issueTexts)}`);
    }
  }
  for (const [word, expected] of Object.entries(expect.suggestionIncludes ?? {})) {
    const issue = response.issues.find(
      (candidate) => request.text.slice(candidate.start, candidate.end) === word,
    );
    if (!issue) {
      failures.push(`no issue for ${JSON.stringify(word)}`);
      continue;
    }
    const missing = expected.filter((s) => !(issue.suggestions ?? []).includes(s));
    if (missing.length > 0) {
      failures.push(
        `suggestions for ${word} miss ${JSON.stringify(missing)}; got ${JSON.stringify(issue.suggestions)}`,
      );
    }
  }
  if (expect.coverageStatus) {
    const actual = response.coverage
      .map((entry) => `${entry.spelling}/${entry.grammar}`)
      .join(",");
    if (actual !== expect.coverageStatus) {
      failures.push(`coverage ${actual} != ${expect.coverageStatus}`);
    }
  }
  if (failures.length > 0) {
    throw new Error(`${caseName}: ${failures.join("; ")}`);
  }
}

export function verifyCase(testCase, response) {
  const expect = testCase.expect ?? {};
  const expectedError = checkErrorExpectations(testCase.name, response, expect);
  if (!expectedError) {
    if (response.ok !== true) {
      throw new Error(`${testCase.name}: unexpected error ${JSON.stringify(response.error)}`);
    }
    checkExpectations(testCase.name, testCase.request, response, expect);
  }
}

/** Stable shape used for the native/WASM differential. */
export function normalizeResponse(result) {
  const response = result.response ?? result;
  if (response.ok === false) {
    return {
      ok: false,
      protocol: response.protocol,
      error: response.error,
    };
  }
  return {
    ok: true,
    protocol: response.protocol,
    status: response.status,
    issues: (response.issues ?? []).map((issue) => ({
      start: issue.start,
      end: issue.end,
      kind: issue.kind,
      language: issue.language,
      message: issue.message,
      suggestions: issue.suggestions,
    })),
    coverage: response.coverage,
    dictionaryGeneration: response.dictionaryGeneration,
  };
}
