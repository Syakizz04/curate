import type { FilterRule, Platform } from "@curate/domain";

const COMBINING_DIACRITICS_REGEX = /\p{Diacritic}/gu;
// Preserve `+` / `#` suffixes on tech terms like C++, C#, F# while stripping standalone punctuation.
const CONTRACTION_APOSTROPHE_REGEX = /(?<=[\p{L}\p{N}])['’](?=[\p{L}\p{N}])/gu;
const NON_TOKEN_CHAR_REGEX = /[^\p{L}\p{N}+#]+/gu;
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
 * - Normalises contractions ("don't" -> "dont", "machine-learning's" -> "machine", "learnings")
 *   Wait: strips possessive "'s" cleanly while folding contractions like "don't" -> "dont".
 * - Preserves symbol suffixes on terms like "c++" and "c#" so they never collide with "c".
 * - Strips leading hashtags ("#crypto" -> "crypto").
 */
export function tokenizeText(input: string): string[] {
  const normalized = normalizeText(input);
  if (normalized.length === 0) {
    return [];
  }

  // Strip English possessive `'s` cleanly so "cat's" -> "cat", while folding contractions ("don't" -> "dont")
  const folded = normalized
    .replace(/(?<=[\p{L}\p{N}])['’]s\b/gu, "")
    .replace(CONTRACTION_APOSTROPHE_REGEX, "");

  return folded
    .replace(NON_TOKEN_CHAR_REGEX, " ")
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/^[+#]+/, ""))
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
