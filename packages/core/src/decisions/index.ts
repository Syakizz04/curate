import type { FilterDecision, MatchedRuleDetail } from "@curate/domain";
import { categorizeMatches } from "../policies/index.js";

function formatRuleSummary(detail: MatchedRuleDetail): string {
  return `${detail.type} "${detail.value}" (in ${detail.field})`;
}

/**
 * Applies Curate's deterministic decision precedence:
 * 1. Hard-block rules (always override allow rules)
 * 2. Explicit allow rules (override standard blocking rules)
 * 3. Standard blocking rules
 * 4. Show content when no blocking rule matches
 */
export function buildFilterDecision(
  contentId: string,
  matches: readonly MatchedRuleDetail[],
): FilterDecision {
  const { hardBlocks, allows, standardBlocks } = categorizeMatches(matches);

  if (hardBlocks.length > 0) {
    const ordered = [...hardBlocks, ...standardBlocks, ...allows];
    const primaryList = hardBlocks.map(formatRuleSummary).join(", ");
    const overrideNote =
      allows.length > 0
        ? `; overrode allow rule(s): ${allows.map(formatRuleSummary).join(", ")}`
        : "";

    return {
      contentId,
      action: "hide",
      matchedRules: ordered.map((item) => item.ruleId),
      matchedRuleDetails: ordered,
      reason: `Hidden by hard-block rule(s): ${primaryList}${overrideNote}.`,
    };
  }

  if (allows.length > 0) {
    const ordered = [...allows, ...standardBlocks];
    const allowList = allows.map(formatRuleSummary).join(", ");
    const overrideNote =
      standardBlocks.length > 0
        ? `; overrode blocking rule(s): ${standardBlocks.map(formatRuleSummary).join(", ")}`
        : "";

    return {
      contentId,
      action: "show",
      matchedRules: ordered.map((item) => item.ruleId),
      matchedRuleDetails: ordered,
      reason: `Shown by allow rule(s): ${allowList}${overrideNote}.`,
    };
  }

  if (standardBlocks.length > 0) {
    const blockList = standardBlocks.map(formatRuleSummary).join(", ");
    return {
      contentId,
      action: "hide",
      matchedRules: standardBlocks.map((item) => item.ruleId),
      matchedRuleDetails: standardBlocks,
      reason: `Hidden by blocking rule(s): ${blockList}.`,
    };
  }

  return {
    contentId,
    action: "show",
    matchedRules: [],
    matchedRuleDetails: [],
    reason: "Shown because no blocking rules matched.",
  };
}
