import type { Platform } from "../content/index.js";

export const ALL_FEEDBACK_ACTIONS = [
  "hide",
  "dismiss",
  "report",
  "restore",
  "not_interested",
  "approve",
  "reject",
] as const;

export type FeedbackAction = (typeof ALL_FEEDBACK_ACTIONS)[number];

export interface FeedbackEvent {
  id: string;
  contentId: string;
  platform: Platform;
  action: FeedbackAction;
  title?: string;
  description?: string;
  source?: string;
  matchedRules?: string[];
  createdAt: string;
}

export function isFeedbackAction(value: unknown): value is FeedbackAction {
  return typeof value === "string" && (ALL_FEEDBACK_ACTIONS as readonly string[]).includes(value);
}

export function isNegativeFeedbackAction(action: FeedbackAction): boolean {
  return (
    action === "hide" || action === "dismiss" || action === "report" || action === "not_interested"
  );
}
