/**
 * Word-authored HTML chunks commonly keep most formatting in `<style>` rules
 * (`p.MsoNormal`, `span.SpellE`, `mso-*` properties) rather than inline
 * styles. Resolve those simple selectors into normalized declarations on the
 * DOM before the shared HTML importer walks it, so class rules and inline
 * styles share one cascade without expanding the importer's security surface.
 */

interface CssRule {
  selector: string;
  declarations: Array<[string, string]>;
  specificity: number;
  order: number;
}

const MSO_PROPERTY_MAP: Record<string, string> = {
  "mso-ansi-font-size": "font-size",
  "mso-bidi-font-size": "font-size",
  "mso-ansi-font-weight": "font-weight",
  "mso-bidi-font-weight": "font-weight",
  "mso-ansi-font-style": "font-style",
  "mso-bidi-font-style": "font-style",
  "mso-bidi-font-family": "font-family",
  "mso-highlight": "background-color",
  "mso-text-raise": "vertical-align",
  "mso-para-margin-top": "margin-top",
  "mso-para-margin-right": "margin-right",
  "mso-para-margin-bottom": "margin-bottom",
  "mso-para-margin-left": "margin-left",
  "mso-para-margin": "margin",
};

function splitCssList(value: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let quote: string | undefined;
  let depth = 0;
  for (const char of value) {
    if (quote) {
      current += char;
      if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    if (char === delimiter && depth === 0) {
      result.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  result.push(current);
  return result;
}

function parseDeclarations(source: string): Array<[string, string]> {
  const declarations: Array<[string, string]> = [];
  for (const chunk of splitCssList(source, ";")) {
    const colon = chunk.indexOf(":");
    if (colon < 0) continue;
    const property = chunk.slice(0, colon).trim().toLowerCase();
    const value = chunk.slice(colon + 1).trim();
    if (!property || !value) continue;
    declarations.push([property, value]);
  }
  return declarations;
}

function skipBalancedBlock(css: string, openIndex: number): number {
  let depth = 0;
  let quote: string | undefined;
  for (let index = openIndex; index < css.length; index += 1) {
    const char = css[index]!;
    if (quote) {
      if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return css.length;
}

function selectorSpecificity(selector: string): number | undefined {
  if (!selector || /[\s>+~:[\]()]/.test(selector)) return undefined;
  const match = /^([A-Za-z][A-Za-z0-9-]*|\*)?((?:[.#][A-Za-z0-9_-]+)*)$/.exec(
    selector,
  );
  if (!match) return undefined;
  const tag = match[1];
  const parts = match[2] ?? "";
  let specificity = tag && tag !== "*" ? 1 : 0;
  for (const part of parts.match(/[.#][A-Za-z0-9_-]+/g) ?? []) {
    specificity += part.startsWith("#") ? 100 : 10;
  }
  return specificity;
}

function parseStylesheet(css: string, startOrder: number): CssRule[] {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: CssRule[] = [];
  let order = startOrder;
  let index = 0;
  while (index < cleaned.length) {
    while (index < cleaned.length && /\s/.test(cleaned[index]!)) index += 1;
    if (index >= cleaned.length) break;
    if (cleaned[index] === "@") {
      const semicolon = cleaned.indexOf(";", index);
      const brace = cleaned.indexOf("{", index);
      if (brace >= 0 && (semicolon < 0 || brace < semicolon)) {
        index = skipBalancedBlock(cleaned, brace);
      } else {
        index = semicolon >= 0 ? semicolon + 1 : cleaned.length;
      }
      continue;
    }
    const brace = cleaned.indexOf("{", index);
    if (brace < 0) break;
    const selectorText = cleaned.slice(index, brace).trim();
    const end = skipBalancedBlock(cleaned, brace);
    const body = cleaned.slice(brace + 1, end - 1);
    const declarations = parseDeclarations(body);
    for (const rawSelector of splitCssList(selectorText, ",")) {
      const selector = rawSelector.trim();
      const specificity = selectorSpecificity(selector);
      if (specificity === undefined || declarations.length === 0) continue;
      rules.push({
        selector,
        declarations,
        specificity,
        order: order++,
      });
    }
    index = end;
  }
  return rules;
}

function matchesSelector(element: Element, selector: string): boolean {
  const match = /^([A-Za-z][A-Za-z0-9-]*|\*)?((?:[.#][A-Za-z0-9_-]+)*)$/.exec(
    selector,
  );
  if (!match) return false;
  const tag = match[1];
  if (tag && tag !== "*" && element.tagName.toLowerCase() !== tag.toLowerCase())
    return false;
  const classes = new Set(
    (element.getAttribute("class") ?? "")
      .split(/\s+/)
      .filter((name): boolean => name.length > 0),
  );
  const id = element.getAttribute("id") ?? "";
  for (const part of match[2]?.match(/[.#][A-Za-z0-9_-]+/g) ?? []) {
    if (part.startsWith(".")) {
      if (!classes.has(part.slice(1))) return false;
    } else if (id !== part.slice(1)) {
      return false;
    }
  }
  return true;
}

function expandBoxShorthand(
  property: string,
  value: string,
): Array<[string, string]> {
  if (property !== "margin" && property !== "padding") {
    return [[property, value]];
  }
  const parts = value.trim().split(/\s+/);
  const [top, right = top, bottom = top, left = right] =
    parts.length === 1
      ? [parts[0]!]
      : parts.length === 2
        ? [parts[0]!, parts[1]!]
        : parts.length === 3
          ? [parts[0]!, parts[1]!, parts[2]!]
          : [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
  return [
    [`${property}-top`, top!],
    [`${property}-right`, right!],
    [`${property}-bottom`, bottom!],
    [`${property}-left`, left!],
  ];
}

function normalizeDeclarations(
  declarations: Array<[string, string]>,
): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  for (const [rawProperty, value] of declarations) {
    const property = MSO_PROPERTY_MAP[rawProperty] ?? rawProperty;
    if (property === "mso-ansi-language") {
      result.push(["__lang", value]);
      continue;
    }
    if (property === "mso-bidi-language") {
      result.push(["__lang-bidi", value]);
      continue;
    }
    if (property === "mso-fareast-language") {
      result.push(["__lang-east-asia", value]);
      continue;
    }
    result.push(...expandBoxShorthand(property, value));
  }
  return result;
}

function collectRulesFromRoots(roots: ParentNode[]): CssRule[] {
  const rules: CssRule[] = [];
  let order = 0;
  for (const root of roots) {
    for (const style of Array.from(root.querySelectorAll("style"))) {
      const css = style.textContent ?? "";
      if (!css.trim()) continue;
      const parsed = parseStylesheet(css, order);
      rules.push(...parsed);
      order += parsed.length;
    }
  }
  return rules;
}

export function applyHtmlChunkStyles(
  root: ParentNode,
  extraCss: string[] = [],
): void {
  const rules = collectRulesFromRoots([root]);
  let order = rules.length;
  for (const css of extraCss) {
    const parsed = parseStylesheet(css, order);
    rules.push(...parsed);
    order += parsed.length;
  }
  if (rules.length === 0 && extraCss.length === 0) return;
  const sorted = rules
    .slice()
    .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
  const elements = Array.from(root.querySelectorAll("*"));
  if (typeof Element !== "undefined" && root instanceof Element) {
    elements.unshift(root);
  }
  for (const element of elements) {
    const declarations = new Map<string, string>();
    for (const rule of sorted) {
      if (!matchesSelector(element, rule.selector)) continue;
      for (const [property, value] of normalizeDeclarations(
        rule.declarations,
      )) {
        declarations.set(property, value);
      }
    }
    const inline = parseDeclarations(element.getAttribute("style") ?? "");
    if (inline.length > 0) {
      for (const [property, value] of normalizeDeclarations(inline)) {
        declarations.set(property, value);
      }
    }
    if (declarations.size === 0) continue;
    const styleParts: string[] = [];
    for (const [property, value] of declarations) {
      if (property === "__lang") {
        if (!element.getAttribute("lang")) element.setAttribute("lang", value);
        continue;
      }
      if (property === "__lang-bidi") {
        if (!element.getAttribute("data-oasis-lang-bidi")) {
          element.setAttribute("data-oasis-lang-bidi", value);
        }
        continue;
      }
      if (property === "__lang-east-asia") {
        if (!element.getAttribute("data-oasis-lang-east-asia")) {
          element.setAttribute("data-oasis-lang-east-asia", value);
        }
        continue;
      }
      styleParts.push(`${property}:${value}`);
    }
    if (styleParts.length > 0) {
      element.setAttribute("style", styleParts.join(";"));
    }
  }
}
