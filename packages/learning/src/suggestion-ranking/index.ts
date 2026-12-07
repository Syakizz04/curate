import { normalizeRule, normalizeSource, normalizeText } from "@curate/core";
import type { FilterRule, Platform, RulePriority, RuleSuggestion, RuleType } from "@curate/domain";
import { CurateError } from "@curate/shared";
import {
  generateCandidateAggregates,
  type CandidatePatternAggregate,
  type GenerateCandidatesOptions,
} from "../candidate-generation/index.js";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function stableSuggestionId(type: RuleType, value: string): string {
  const normalized =
    type === "blocked_source" || type === "allowed_source"
      ? normalizeSource(value)
      : normalizeText(value);
  const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `sug-${type}-${slug || "item"}`;
}

/**
 * Computes a transparent, deterministic confidence score in [0.1, 0.95].
 * High frequency alone never implies 100% certainty—user approval is always required.
 */
export function scoreCandidate(candidate: CandidatePatternAggregate): number {
  const distinctScore = Math.min(0.45, candidate.distinctContentCount * 0.14);
  const eventScore = Math.min(0.15, candidate.occurrenceCount * 0.04);

  let specificityBonus = 0.08;
  if (candidate.type === "blocked_source") {
    specificityBonus = 0.24;
  } else if (candidate.type === "blocked_phrase") {
    specificityBonus = 0.2;
  } else if (candidate.isHashtag) {
    specificityBonus = 0.16;
  }

  const platformFocusBonus = candidate.platforms.length === 1 ? 0.05 : 0.02;
  const liftAdjustment =
    candidate.contrastiveLift !== undefined
      ? candidate.contrastiveLift >= 3
        ? 0.08
        : candidate.contrastiveLift < 1.5
          ? -0.1
          : 0
      : 0;

  return Number(
    clamp(
      distinctScore + eventScore + specificityBonus + platformFocusBonus + liftAdjustment,
      0.1,
      0.95,
    ).toFixed(3),
  );
}

function buildSuggestionReason(candidate: CandidatePatternAggregate): string {
  const platformText = candidate.platforms.join(", ");
  const kind =
    candidate.type === "blocked_source"
      ? "source"
      : candidate.type === "blocked_phrase"
        ? "phrase"
        : candidate.isHashtag
          ? "hashtag"
          : "keyword";

  const liftNote =
    candidate.contrastiveLift !== undefined && candidate.contrastiveLift >= 2
      ? ` (${candidate.contrastiveLift}x more frequent than in normal feed posts)`
      : "";

  return `Recurring ${kind} "${candidate.value}" appeared in ${candidate.distinctContentCount} distinct hidden/reported posts (${candidate.occurrenceCount} feedback events) on ${platformText}${liftNote}.`;
}

export interface RankSuggestionsOptions extends GenerateCandidatesOptions {
  maxSuggestions?: number;
  now?: () => string;
}

/**
 * Runs the full local feedback-learning pipeline and returns ranked pending RuleSuggestions.
 * Does NOT modify active filtering rules.
 */
export function generateRankedSuggestions(options: RankSuggestionsOptions): RuleSuggestion[] {
  const now = (options.now ?? (() => new Date().toISOString()))();
  const maxSuggestions = options.maxSuggestions ?? 15;
  const candidates = generateCandidateAggregates(options);

  const suggestions: RuleSuggestion[] = candidates.map((candidate) => ({
    id: stableSuggestionId(candidate.type, candidate.value),
    type: candidate.type,
    value: candidate.value,
    platforms: candidate.platforms,
    occurrenceCount: candidate.occurrenceCount,
    distinctContentCount: candidate.distinctContentCount,
    supportingFeedbackIds: candidate.supportingFeedbackIds,
    examples: candidate.examples,
    confidence: scoreCandidate(candidate),
    reason: buildSuggestionReason(candidate),
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }));

  suggestions.sort(
    (a, b) =>
      b.confidence - a.confidence ||
      b.distinctContentCount - a.distinctContentCount ||
      b.value.length - a.value.length ||
      a.value.localeCompare(b.value),
  );

  // Deduplicate keywords and shorter sub-phrases that are completely subsumed by a longer
  // phrase with identical supporting posts so the review queue stays concise.
  const selected: RuleSuggestion[] = [];
  const selectedPhrasesBySig = new Map<string, string[]>();

  for (const suggestion of suggestions) {
    const postSig = suggestion.supportingFeedbackIds.join(",");

    if (suggestion.type === "blocked_phrase") {
      const existingPhrases = selectedPhrasesBySig.get(postSig) ?? [];
      const isSubsumedByLongerPhrase = existingPhrases.some(
        (longer) =>
          longer.length > suggestion.value.length &&
          ` ${longer} `.includes(` ${suggestion.value} `),
      );
      if (isSubsumedByLongerPhrase) {
        continue;
      }
      selected.push(suggestion);
      existingPhrases.push(suggestion.value);
      selectedPhrasesBySig.set(postSig, existingPhrases);
    } else if (suggestion.type === "blocked_keyword") {
      const existingPhrases = selectedPhrasesBySig.get(postSig) ?? [];
      const isSubsumedByPhrase = existingPhrases.some((phrase) =>
        ` ${phrase} `.includes(` ${suggestion.value} `),
      );
      if (!isSubsumedByPhrase) {
        selected.push(suggestion);
      }
    } else {
      selected.push(suggestion);
    }

    if (selected.length >= maxSuggestions) {
      break;
    }
  }

  return selected;
}

export interface ApprovalEdits {
  value?: string | undefined;
  type?: RuleType | undefined;
  platforms?: Platform[] | undefined;
  priority?: RulePriority | undefined;
}

export function approveSuggestion(
  suggestion: RuleSuggestion,
  activeRules: readonly FilterRule[],
  edits: ApprovalEdits = {},
  now = new Date().toISOString(),
): { suggestion: RuleSuggestion; rule: FilterRule } {
  const type = edits.type ?? suggestion.type;
  const rawValue = edits.value?.trim() || suggestion.value;
  const platforms =
    edits.platforms && edits.platforms.length > 0 ? edits.platforms : suggestion.platforms;

  const candidateRule = normalizeRule({
    id: `rule-sug-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    value: rawValue,
    platforms,
    enabled: true,
    origin: "suggested",
    priority: edits.priority ?? (type === "blocked_source" ? "hard" : "normal"),
    createdAt: now,
    updatedAt: now,
  });

  // Prevent duplicating an identical active rule
  const existingMatch = activeRules.find(
    (rule) =>
      rule.type === candidateRule.type &&
      rule.value === candidateRule.value &&
      rule.platforms.length === candidateRule.platforms.length &&
      rule.platforms.every((p) => candidateRule.platforms.includes(p)),
  );

  if (existingMatch) {
    throw new CurateError(
      `An active rule for ${candidateRule.type} "${candidateRule.value}" already exists.`,
      { code: "VALIDATION_ERROR" },
    );
  }

  const approvedSuggestion: RuleSuggestion = {
    ...suggestion,
    type: candidateRule.type,
    value: candidateRule.value,
    platforms: candidateRule.platforms,
    status: "approved",
    approvedRuleId: candidateRule.id,
    updatedAt: now,
  };

  return { suggestion: approvedSuggestion, rule: candidateRule };
}

export function rejectSuggestion(
  suggestion: RuleSuggestion,
  now = new Date().toISOString(),
): RuleSuggestion {
  return {
    ...suggestion,
    status: "rejected",
    rejectedAtFeedbackCount: suggestion.distinctContentCount,
    updatedAt: now,
  };
}

export function revertApprovedSuggestion(
  suggestion: RuleSuggestion,
  activeRules: readonly FilterRule[],
  now = new Date().toISOString(),
): { suggestion: RuleSuggestion; removedRuleId: string | null } {
  const matchedRule = suggestion.approvedRuleId
    ? activeRules.find((r) => r.id === suggestion.approvedRuleId)
    : activeRules.find(
        (r) =>
          r.origin === "suggested" && r.type === suggestion.type && r.value === suggestion.value,
      );

  const nextSuggestion: RuleSuggestion = {
    id: suggestion.id,
    type: suggestion.type,
    value: suggestion.value,
    platforms: suggestion.platforms,
    occurrenceCount: suggestion.occurrenceCount,
    distinctContentCount: suggestion.distinctContentCount,
    supportingFeedbackIds: suggestion.supportingFeedbackIds,
    ...(suggestion.examples ? { examples: suggestion.examples } : {}),
    confidence: suggestion.confidence,
    reason: suggestion.reason,
    status: "rejected",
    createdAt: suggestion.createdAt,
    updatedAt: now,
    rejectedAtFeedbackCount: suggestion.distinctContentCount,
  };

  return {
    suggestion: nextSuggestion,
    removedRuleId: matchedRule?.id ?? null,
  };
}
