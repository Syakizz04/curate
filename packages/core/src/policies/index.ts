import {
  isAllowRuleType,
  isBlockingRuleType,
  type FilterRule,
  type MatchedRuleDetail,
  type RulePriority,
} from "@curate/domain";

/**
 * Resolves the effective priority of a rule.
 * `blocked_source` defaults to "hard" unless explicitly downgraded to "normal".
 * Any blocking rule can be explicitly marked `priority: "hard"`.
 */
export function getEffectivePriority(rule: FilterRule): RulePriority {
  if (rule.priority !== undefined) {
    return rule.priority;
  }
  return rule.type === "blocked_source" ? "hard" : "normal";
}

export interface CategorizedMatches {
  hardBlocks: MatchedRuleDetail[];
  allows: MatchedRuleDetail[];
  standardBlocks: MatchedRuleDetail[];
}

export function categorizeMatches(matches: readonly MatchedRuleDetail[]): CategorizedMatches {
  const hardBlocks: MatchedRuleDetail[] = [];
  const allows: MatchedRuleDetail[] = [];
  const standardBlocks: MatchedRuleDetail[] = [];

  for (const match of matches) {
    if (isBlockingRuleType(match.type)) {
      if (match.priority === "hard") {
        hardBlocks.push(match);
      } else {
        standardBlocks.push(match);
      }
    } else if (isAllowRuleType(match.type)) {
      allows.push(match);
    }
  }

  return { hardBlocks, allows, standardBlocks };
}
