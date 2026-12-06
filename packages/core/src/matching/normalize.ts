import type { FilterRule, Platform } from "@curate/domain";

const COMBINING_DIACRITICS_REGEX = /\p{Diacritic}/gu;
const NON_WORD_REGEX = /[^\p{L}\p{N}]+/gu;
const CJK_SCRIPT_REGEX = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/**
 * Deterministically normalises text for matching:
 * - Unicode NFKC normalisation
 * - Diacritic folding (e.g., "café" -> "cafe")
 * - Lowercasing
 * - Whitespace collapsing
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .normalize("NFD")
    .replace(COMBINING_DIACRITICS_REGEX, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits normalised text into Unicode-aware alphanumeric tokens.
 * Punctuation and separators act as token boundaries to prevent accidental substring matches.
 */
export function tokenizeText(input: string): string[] {
  const normalized = normalizeText(input);
  if (normalized.length === 0) {
    return [];
  }
  return normalized
    .replace(NON_WORD_REGEX, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

export function containsCjkScript(input: string): boolean {
  return CJK_SCRIPT_REGEX.test(input);
}

/**
 * Normalises a source identifier (subreddit, YouTube channel, Threads handle).
 * Strips leading slashes and collapses whitespace while preserving canonical prefix if present.
 */
export function normalizeSource(input: string): string {
  return normalizeText(input).replace(/^\/+/, "");
}

/**
 * Strips common platform source prefixes (`r/`, `u/`, `@`) so users can enter
 * either `r/cryptocurrency` or `cryptocurrency`, `@handle` or `handle`.
 */
export function stripSourcePrefix(normalizedSource: string): string {
  return normalizedSource.replace(/^(?:r\/|u\/|@)/, "").trim();
}

/**
 * Normalises a FilterRule value and deduplicates platform scopes deterministically.
 */
export function normalizeRule(rule: FilterRule): FilterRule {
  const uniquePlatforms: Platform[] = [];
  for (const platform of rule.platforms) {
    if (!uniquePlatforms.includes(platform)) {
      uniquePlatforms.push(platform);
    }
  }

  const normalizedValue =
    rule.type === "blocked_source" || rule.type === "allowed_source"
      ? normalizeSource(rule.value)
      : normalizeText(rule.value);

  return {
    ...rule,
    value: normalizedValue,
    platforms: uniquePlatforms,
  };
}
