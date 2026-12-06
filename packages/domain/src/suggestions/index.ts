import type { Platform } from "../content/index.js";
import type { RuleType } from "../rules/index.js";

export type SuggestionStatus = "pending" | "approved" | "rejected";

export interface SuggestionEvidence {
  feedbackId: string;
  contentId: string;
  platform: Platform;
  title?: string;
  source?: string;
  createdAt: string;
}

export interface RuleSuggestion {
  id: string;
  type: RuleType;
  value: string;
  platforms: Platform[];
  occurrenceCount: number;
  distinctContentCount: number;
  supportingFeedbackIds: string[];
  examples?: SuggestionEvidence[];
  confidence: number;
  reason: string;
  status: SuggestionStatus;
  createdAt: string;
  updatedAt?: string;
  approvedRuleId?: string;
  rejectedAtFeedbackCount?: number;
}
