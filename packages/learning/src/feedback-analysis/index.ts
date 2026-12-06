import { isNegativeFeedbackAction, type FeedbackEvent } from "@curate/domain";

export interface AnalyzedFeedback {
  negativeEvents: FeedbackEvent[];
  restoredContentIds: Set<string>;
}

/**
 * Separates actionable negative feedback (hide, dismiss, report, not_interested)
 * from content that the user later manually restored.
 */
export function analyzeFeedbackEvents(events: readonly FeedbackEvent[]): AnalyzedFeedback {
  const latestActionByContent = new Map<string, FeedbackEvent>();

  for (const event of events) {
    const existing = latestActionByContent.get(event.contentId);
    if (!existing || event.createdAt >= existing.createdAt) {
      latestActionByContent.set(event.contentId, event);
    }
  }

  const restoredContentIds = new Set<string>();
  for (const [contentId, latest] of latestActionByContent.entries()) {
    if (latest.action === "restore") {
      restoredContentIds.add(contentId);
    }
  }

  const negativeEvents = events.filter(
    (event) => isNegativeFeedbackAction(event.action) && !restoredContentIds.has(event.contentId),
  );

  return { negativeEvents, restoredContentIds };
}
