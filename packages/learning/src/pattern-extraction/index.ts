import { normalizeSource, normalizeText, tokenizeText } from "@curate/core";
import type { ContentItem, FeedbackEvent, RuleType } from "@curate/domain";

const STOPWORDS = new Set([
  // English stopwords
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
  "dont",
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
  "really",
  "see",
  "she",
  "should",
  "so",
  "some",
  "still",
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
  "want",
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
  // Malay / Indonesian / Manglish high-frequency function words
  "ada",
  "aku",
  "ambil",
  "ambik",
  "apa",
  "atas",
  "atau",
  "awak",
  "bagi",
  "baik",
  "balik",
  "banyak",
  "baru",
  "bawah",
  "belum",
  "benda",
  "bila",
  "bkn",
  "blh",
  "blm",
  "boleh",
  "buat",
  "bukan",
  "byk",
  "cakap",
  "cuma",
  "dah",
  "dalam",
  "dan",
  "dapat",
  "dari",
  "daripada",
  "dekat",
  "dengan",
  "dgn",
  "di",
  "dia",
  "diorang",
  "dkt",
  "dlm",
  "dpt",
  "hari",
  "ini",
  "itu",
  "jadi",
  "jangan",
  "jd",
  "je",
  "jer",
  "jgn",
  "juga",
  "jugak",
  "kalau",
  "kami",
  "kan",
  "kat",
  "kata",
  "kau",
  "ke",
  "kena",
  "kenapa",
  "kerana",
  "kita",
  "klu",
  "ko",
  "korang",
  "kot",
  "la",
  "lagi",
  "lah",
  "lain",
  "lepas",
  "luar",
  "macam",
  "mana",
  "masa",
  "masih",
  "mcm",
  "memang",
  "mereka",
  "mmg",
  "mungkin",
  "nak",
  "nanti",
  "ni",
  "orang",
  "org",
  "pada",
  "paling",
  "pergi",
  "pernah",
  "pula",
  "pulak",
  "pun",
  "punya",
  "rasa",
  "sahaja",
  "saja",
  "sama",
  "sampai",
  "sangat",
  "saya",
  "sbb",
  "sebab",
  "sebelum",
  "sekali",
  "selalu",
  "semua",
  "sendiri",
  "sgt",
  "siapa",
  "sikit",
  "skit",
  "sudah",
  "tahu",
  "tak",
  "takde",
  "takleh",
  "taknak",
  "tapi",
  "tau",
  "tengok",
  "terlalu",
  "tetapi",
  "tgk",
  "tiada",
  "tu",
  "untuk",
  "utk",
  "weh",
  "xde",
  "xnak",
  "yang",
  "yg",
  // Platform UI chrome / filler chatter / generic headline glue words
  "ago",
  "best",
  "bro",
  "comment",
  "comments",
  "curate",
  "days",
  "dismiss",
  "downvote",
  "edited",
  "first",
  "follow",
  "following",
  "full",
  "guys",
  "haha",
  "hahaha",
  "hours",
  "idk",
  "imo",
  "join",
  "last",
  "latest",
  "likes",
  "lmao",
  "lol",
  "month",
  "months",
  "official",
  "omg",
  "original",
  "part",
  "past",
  "pinned",
  "promoted",
  "replies",
  "reply",
  "repost",
  "reposted",
  "share",
  "shorts",
  "sis",
  "sponsored",
  "subscribe",
  "subscribed",
  "tbh",
  "today",
  "top",
  "translate",
  "translated",
  "translation",
  "update",
  "upvote",
  "verified",
  "views",
  "week",
  "weeks",
  "wtf",
  "year",
  "years",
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

function extractPatternsFromFields(fields: {
  title?: string;
  description?: string;
  source?: string;
}): ExtractedPattern[] {
  const results = new Map<string, ExtractedPattern>();
  const add = (pattern: ExtractedPattern) => {
    const key = `${pattern.type}::${pattern.value}`;
    if (!results.has(key)) {
      results.set(key, pattern);
    }
  };

  if (fields.source) {
    const normalizedSrc = normalizeSource(fields.source);
    if (normalizedSrc.length >= 2) {
      add({ type: "blocked_source", value: normalizedSrc });
    }
  }

  const combinedText = [fields.title ?? "", fields.description ?? ""].join(" ").trim();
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

  // Bigram and trigram phrases (bounded by non-stopwords, and skip phrases made mostly of stopwords)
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

/**
 * Extracts candidate keywords, multiword phrases (bigrams/trigrams), hashtags,
 * and recurring source names from a single feedback event.
 */
export function extractPatternsFromEvent(event: FeedbackEvent): ExtractedPattern[] {
  return extractPatternsFromFields({
    ...(event.title ? { title: event.title } : {}),
    ...(event.description ? { description: event.description } : {}),
    ...(event.source ? { source: event.source } : {}),
  });
}

/**
 * Extracts normalized pattern keys from a seen feed ContentItem for privacy-safe
 * background document-frequency tracking (no raw post text stored).
 */
export function extractBackgroundPatternKeys(item: ContentItem): string[] {
  const patterns = extractPatternsFromFields({
    title: item.title,
    ...(item.description ? { description: item.description } : {}),
    ...(item.source ? { source: item.source } : {}),
  });
  return patterns.map((p) => `${p.type}::${p.value}`);
}
