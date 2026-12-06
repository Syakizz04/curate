import { normalizeSource, normalizeText, tokenizeText } from "@curate/core";
import type { FeedbackEvent, RuleType } from "@curate/domain";

const STOPWORDS = new Set([
  "a",
  "about",
  "after",
  "all",
  "also",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "day",
  "did",
  "do",
  "does",
  "for",
  "from",
  "get",
  "got",
  "had",
  "has",
  "have",
  "he",
  "her",
  "here",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "make",
  "me",
  "more",
  "most",
  "my",
  "new",
  "no",
  "not",
  "now",
  "of",
  "on",
  "one",
  "only",
  "or",
  "our",
  "out",
  "over",
  "post",
  "see",
  "she",
  "should",
  "so",
  "some",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "too",
  "up",
  "us",
  "very",
  "video",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

const HASHTAG_REGEX = /#([\p{L}\p{N}_]{2,40})/gu;

export interface ExtractedPattern {
  type: Extract<RuleType, "blocked_keyword" | "blocked_phrase" | "blocked_source">;
  value: string;
  isHashtag?: boolean;
}

function isUsefulKeyword(token: string): boolean {
  if (token.length < 3 || /^\d+$/.test(token)) {
    return false;
  }
  return !STOPWORDS.has(token);
}

/**
 * Extracts candidate keywords, multiword phrases (bigrams/trigrams), hashtags,
 * and recurring source names from a single feedback event.
 */
export function extractPatternsFromEvent(event: FeedbackEvent): ExtractedPattern[] {
  const results = new Map<string, ExtractedPattern>();
  const add = (pattern: ExtractedPattern) => {
    const key = `${pattern.type}::${pattern.value}`;
    if (!results.has(key)) {
      results.set(key, pattern);
    }
  };

  if (event.source) {
    const normalizedSrc = normalizeSource(event.source);
    if (normalizedSrc.length >= 2) {
      add({ type: "blocked_source", value: normalizedSrc });
    }
  }

  const combinedText = [event.title ?? "", event.description ?? ""].join(" ").trim();
  if (!combinedText) {
    return Array.from(results.values());
  }

  // Extract explicit hashtags as high-signal keywords
  for (const match of combinedText.matchAll(HASHTAG_REGEX)) {
    const tag = normalizeText(match[1] ?? "");
    if (tag.length >= 2 && !STOPWORDS.has(tag)) {
      add({ type: "blocked_keyword", value: tag, isHashtag: true });
    }
  }

  const tokens = tokenizeText(combinedText);

  // Unigram keywords
  for (const token of tokens) {
    if (isUsefulKeyword(token)) {
      add({ type: "blocked_keyword", value: token });
    }
  }

  // Bigram and trigram phrases (bounded by non-stopwords)
  for (let n = 2; n <= 3; n++) {
    for (let i = 0; i <= tokens.length - n; i++) {
      const slice = tokens.slice(i, i + n);
      const first = slice[0];
      const last = slice[slice.length - 1];
      if (!first || !last) continue;
      if (!isUsefulKeyword(first) || !isUsefulKeyword(last)) continue;

      const phrase = slice.join(" ");
      add({ type: "blocked_phrase", value: phrase });
    }
  }

  return Array.from(results.values());
}
