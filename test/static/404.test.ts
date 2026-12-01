import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const NOT_FOUND_PAGE_PATH = resolve(REPO_ROOT, "static/404.html");
const TOKENS_PATH = resolve(REPO_ROOT, "src/lib/styles/tokens.css");
const STATIC_FONTS_DIR = resolve(REPO_ROOT, "static/fonts");
const FONTSOURCE_DIR = resolve(REPO_ROOT, "node_modules/@fontsource-variable");

const ROOT_BLOCK_PATTERN = /:root\s*\{([^}]*)\}/;
const COMMENT_START = "/*";
const COMMENT_END = "*/";
const DECLARATION_SEPARATOR = ";";
const PROPERTY_VALUE_SEPARATOR = ":";
const CUSTOM_PROPERTY_PREFIX = "--";
const HTML_URL_ATTRIBUTE_PATTERN = /\b(?:src|href)\s*=\s*"([^"]*)"/g;
const CSS_URL_PATTERN = /url\(["']?([^"')\s]+)/g;
const WHITESPACE_PATTERN = /\s+/g;
const ROOT_ABSOLUTE_PREFIX = "/";
const PROTOCOL_RELATIVE_PREFIX = "//";
const MIN_EXPECTED_ITEMS = 1;

const FONT_FILES = [
  { file: "fraunces-latin-wght-normal.woff2", package: "fraunces" },
  { file: "inter-latin-wght-normal.woff2", package: "inter" }
] as const;

function normalise(value: string): string {
  return value.trim().replace(WHITESPACE_PATTERN, " ");
}

function stripComments(source: string): string {
  const start = source.indexOf(COMMENT_START);
  if (start === -1) {
    return source;
  }
  const end = source.indexOf(COMMENT_END, start);
  if (end === -1) {
    return source.slice(0, start);
  }
  return source.slice(0, start) + stripComments(source.slice(end + COMMENT_END.length));
}

function parseRootProperties(source: string): Map<string, string> {
  const rootBlock = ROOT_BLOCK_PATTERN.exec(stripComments(source));
  const properties = new Map<string, string>();
  if (!rootBlock) {
    return properties;
  }
  for (const declaration of rootBlock[1].split(DECLARATION_SEPARATOR)) {
    const separatorIndex = declaration.indexOf(PROPERTY_VALUE_SEPARATOR);
    const name = declaration.slice(0, separatorIndex).trim();
    if (separatorIndex !== -1 && name.startsWith(CUSTOM_PROPERTY_PREFIX)) {
      properties.set(name, normalise(declaration.slice(separatorIndex + PROPERTY_VALUE_SEPARATOR.length)));
    }
  }
  return properties;
}

function collectUrls(html: string): string[] {
  const attributeUrls = Array.from(html.matchAll(HTML_URL_ATTRIBUTE_PATTERN), (match) => match[1]);
  const cssUrls = Array.from(html.matchAll(CSS_URL_PATTERN), (match) => match[1]);
  return [...attributeUrls, ...cssUrls];
}

describe("static 404 page", () => {
  const html = readFileSync(NOT_FOUND_PAGE_PATH, "utf8");

  it("declares only custom properties that match tokens.css", () => {
    const pageProperties = parseRootProperties(html);
    const tokens = parseRootProperties(readFileSync(TOKENS_PATH, "utf8"));

    const mismatches = [...pageProperties]
      .filter(([name, value]) => tokens.get(name) !== value)
      .map(([name, value]) => `${name}: page has "${value}", tokens.css has "${tokens.get(name) ?? "nothing"}"`);

    expect(pageProperties.size).toBeGreaterThanOrEqual(MIN_EXPECTED_ITEMS);
    expect(mismatches).toEqual([]);
  });

  it("uses only root-absolute urls", () => {
    const urls = collectUrls(html);

    const relative = urls.filter((url) => !url.startsWith(ROOT_ABSOLUTE_PREFIX) || url.startsWith(PROTOCOL_RELATIVE_PREFIX));

    expect(urls.length).toBeGreaterThanOrEqual(MIN_EXPECTED_ITEMS);
    expect(relative).toEqual([]);
  });

  it.each(FONT_FILES)("keeps $file identical to the fontsource copy", ({ file, package: fontPackage }) => {
    const copy = readFileSync(resolve(STATIC_FONTS_DIR, file));
    const source = readFileSync(resolve(FONTSOURCE_DIR, fontPackage, "files", file));

    expect(copy.equals(source)).toBe(true);
  });
});
