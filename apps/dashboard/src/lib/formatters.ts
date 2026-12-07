import type { FeedbackAction, Platform, RuleType } from "@curate/domain";

const PLATFORM_LABELS: Record<Platform, string> = {
  reddit: "Reddit",
  youtube: "YouTube",
  threads: "Threads",
};

const RULE_TYPE_LABELS: Record<RuleType, string> = {
  blocked_keyword: "Blocked keyword",
  blocked_phrase: "Blocked phrase",
  allowed_keyword: "Allowed keyword",
  blocked_source: "Blocked source",
  allowed_source: "Allowed source",
  blocked_category: "Blocked category",
};

const FEEDBACK_ACTION_LABELS: Record<FeedbackAction, string> = {
  hide: "Hidden",
  dismiss: "Dismissed",
  report: "Reported",
  restore: "Restored",
  not_interested: "Not interested",
  approve: "Approved",
  reject: "Rejected",
};

export function formatPlatform(platform: Platform): string {
  return PLATFORM_LABELS[platform] ?? platform;
}

export function formatPlatforms(platforms: readonly Platform[]): string {
  return platforms.map(formatPlatform).join(", ");
}

export function formatRuleType(type: RuleType): string {
  return RULE_TYPE_LABELS[type] ?? type;
}

export function formatFeedbackAction(action: FeedbackAction): string {
  return FEEDBACK_ACTION_LABELS[action] ?? action;
}

export function formatStorageBackend(backend: "indexeddb" | "memory" | undefined): string {
  return backend === "memory" ? "In-Memory (Session)" : "IndexedDB (Local)";
}
