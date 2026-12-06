import type { ContentItem, Platform } from "../content/index.js";

export const ALL_RULE_TYPES = [
  "blocked_keyword",
  "blocked_phrase",
  "allowed_keyword",
  "blocked_source",
  "allowed_source",
  "blocked_category",
] as const;

export type RuleType = (typeof ALL_RULE_TYPES)[number];

export type RuleOrigin = "manual" | "suggested" | "imported";

export type RulePriority = "hard" | "normal";

export type MatchedField = "title" | "description" | "author" | "source" | "category" | "url";

export interface FilterRule {
  id: string;
  type: RuleType;
  value: string;
  platforms: Platform[];
  enabled: boolean;
  origin: RuleOrigin;
  priority?: RulePriority;
  createdAt: string;
  updatedAt: string;
}

export type FilterAction = "show" | "hide";

export interface MatchedRuleDetail {
  ruleId: string;
  type: RuleType;
  value: string;
  priority: RulePriority;
  field: MatchedField;
}

export interface FilterDecision {
  contentId: string;
  action: FilterAction;
  matchedRules: string[];
  reason: string;
  matchedRuleDetails?: MatchedRuleDetail[];
}

export interface FilteringEngine {
  evaluate(content: ContentItem, rules: readonly FilterRule[]): FilterDecision;
}

export function isRuleType(value: unknown): value is RuleType {
  return typeof value === "string" && (ALL_RULE_TYPES as readonly string[]).includes(value);
}

export function isBlockingRuleType(type: RuleType): boolean {
  return (
    type === "blocked_keyword" ||
    type === "blocked_phrase" ||
    type === "blocked_source" ||
    type === "blocked_category"
  );
}

export function isAllowRuleType(type: RuleType): boolean {
  return type === "allowed_keyword" || type === "allowed_source";
}
