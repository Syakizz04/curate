import type {
  ContentItem,
  FilterDecision,
  FilteringEngine,
  FilterRule,
  MatchedRuleDetail,
} from "@curate/domain";
import { buildFilterDecision } from "../decisions/index.js";
import { matchRuleAgainstContent } from "../matching/matchers.js";
import { getEffectivePriority } from "../policies/index.js";

export class RuleBasedFilteringEngine implements FilteringEngine {
  public evaluate(content: ContentItem, rules: readonly FilterRule[]): FilterDecision {
    const matches: MatchedRuleDetail[] = [];

    for (const rule of rules) {
      if (!rule.enabled) {
        continue;
      }

      if (!rule.platforms.includes(content.platform)) {
        continue;
      }

      const matchedField = matchRuleAgainstContent(content, rule);
      if (matchedField !== null) {
        matches.push({
          ruleId: rule.id,
          type: rule.type,
          value: rule.value,
          priority: getEffectivePriority(rule),
          field: matchedField,
        });
      }
    }

    return buildFilterDecision(content.id, matches);
  }

  public evaluateBatch(
    items: readonly ContentItem[],
    rules: readonly FilterRule[],
  ): FilterDecision[] {
    return items.map((item) => this.evaluate(item, rules));
  }
}

export function createFilteringEngine(): RuleBasedFilteringEngine {
  return new RuleBasedFilteringEngine();
}
