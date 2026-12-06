import type { ContentItem, FilterRule, MatchedField } from "@curate/domain";
import {
  containsCjkScript,
  normalizeSource,
  normalizeText,
  stripSourcePrefix,
  tokenizeText,
} from "./normalize.js";

/**
 * Checks whether `needleTokens` occurs as a contiguous token subsequence inside `haystackTokens`.
 */
export function hasTokenSequence(
  haystackTokens: readonly string[],
  needleTokens: readonly string[],
): boolean {
  if (needleTokens.length === 0 || needleTokens.length > haystackTokens.length) {
    return false;
  }

  const maxStart = haystackTokens.length - needleTokens.length;
  for (let i = 0; i <= maxStart; i++) {
    let allMatch = true;
    for (let j = 0; j < needleTokens.length; j++) {
      if (haystackTokens[i + j] !== needleTokens[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return true;
    }
  }

  return false;
}

/**
 * Matches a keyword or phrase against text with token-boundary awareness.
 * Falls back to normalized substring matching for non-space-delimited CJK scripts.
 */
export function matchesTextRule(text: string, ruleValue: string): boolean {
  const normalizedRule = normalizeText(ruleValue);
  if (normalizedRule.length === 0) {
    return false;
  }

  const normalizedText = normalizeText(text);
  if (normalizedText.length === 0) {
    return false;
  }

  if (containsCjkScript(normalizedRule)) {
    return normalizedText.includes(normalizedRule);
  }

  const ruleTokens = tokenizeText(normalizedRule);
  const textTokens = tokenizeText(normalizedText);
  return hasTokenSequence(textTokens, ruleTokens);
}

/**
 * Matches a source rule against a source or author string.
 * Matches exact normalized strings or prefix-stripped identifiers (`r/foo` <-> `foo`, `@bar` <-> `bar`).
 */
export function matchesSourceValue(candidate: string, ruleValue: string): boolean {
  const normalizedRule = normalizeSource(ruleValue);
  const normalizedCandidate = normalizeSource(candidate);
  if (normalizedRule.length === 0 || normalizedCandidate.length === 0) {
    return false;
  }

  if (normalizedCandidate === normalizedRule) {
    return true;
  }

  const strippedRule = stripSourcePrefix(normalizedRule);
  const strippedCandidate = stripSourcePrefix(normalizedCandidate);
  return strippedRule.length > 0 && strippedCandidate === strippedRule;
}

/**
 * Evaluates a single rule against a ContentItem, returning the first matched field or null.
 */
export function matchRuleAgainstContent(
  content: ContentItem,
  rule: FilterRule,
): MatchedField | null {
  switch (rule.type) {
    case "blocked_keyword":
    case "blocked_phrase":
    case "allowed_keyword": {
      if (matchesTextRule(content.title, rule.value)) {
        return "title";
      }
      if (content.description && matchesTextRule(content.description, rule.value)) {
        return "description";
      }
      return null;
    }
    case "blocked_source":
    case "allowed_source": {
      if (content.source && matchesSourceValue(content.source, rule.value)) {
        return "source";
      }
      if (content.author && matchesSourceValue(content.author, rule.value)) {
        return "author";
      }
      return null;
    }
    case "blocked_category": {
      if (content.category && matchesTextRule(content.category, rule.value)) {
        return "category";
      }
      return null;
    }
  }
}
