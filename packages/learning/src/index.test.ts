import type { FeedbackEvent, FilterRule } from "@curate/domain";
import { describe, expect, it } from "vitest";
import {
  approveSuggestion,
  generateRankedSuggestions,
  rejectSuggestion,
  revertApprovedSuggestion,
} from "./index.js";

const NOW = "2026-01-01T00:00:00.000Z";

function makeFeedback(
  overrides: Partial<FeedbackEvent> & Pick<FeedbackEvent, "id" | "contentId">,
): FeedbackEvent {
  return {
    platform: "reddit",
    action: "hide",
    createdAt: NOW,
    ...overrides,
  };
}

describe("@curate/learning feedback-driven suggestion pipeline", () => {
  it("does not suggest rules from a single hidden post", () => {
    const feedback = [
      makeFeedback({
        id: "f1",
        contentId: "c1",
        title: "Shocking celebrity gossip update",
        source: "r/gossip",
      }),
    ];

    const suggestions = generateRankedSuggestions({ feedback, rules: [] });
    expect(suggestions).toEqual([]);
  });

  it("extracts and ranks recurring phrases, keywords, hashtags, and sources with evidence", () => {
    const feedback: FeedbackEvent[] = [
      makeFeedback({
        id: "f1",
        contentId: "c1",
        action: "hide",
        title: "Breaking celebrity gossip from last night #drama",
        source: "r/TabloidCentral",
      }),
      makeFeedback({
        id: "f2",
        contentId: "c2",
        action: "dismiss",
        title: "Weekly celebrity gossip roundup #drama",
        source: "r/TabloidCentral",
      }),
      makeFeedback({
        id: "f3",
        contentId: "c3",
        action: "report",
        title: "More celebrity gossip rumours today",
        source: "r/TabloidCentral",
      }),
    ];

    const activeRules: FilterRule[] = [];
    const suggestions = generateRankedSuggestions({ feedback, rules: activeRules });

    // Learning must never silently mutate active rules
    expect(activeRules).toHaveLength(0);

    const sourceSug = suggestions.find(
      (s) => s.type === "blocked_source" && s.value === "r/tabloidcentral",
    );
    const phraseSug = suggestions.find(
      (s) => s.type === "blocked_phrase" && s.value === "celebrity gossip",
    );
    const hashtagSug = suggestions.find((s) => s.type === "blocked_keyword" && s.value === "drama");

    expect(sourceSug).toBeDefined();
    expect(sourceSug?.distinctContentCount).toBe(3);
    expect(sourceSug?.examples?.length).toBeGreaterThanOrEqual(2);
    expect(phraseSug).toBeDefined();
    expect(phraseSug?.distinctContentCount).toBe(3);
    expect(hashtagSug).toBeDefined();
    expect(hashtagSug?.distinctContentCount).toBe(2);
  });

  it("excludes posts that were manually restored by the user", () => {
    const feedback: FeedbackEvent[] = [
      makeFeedback({
        id: "f1",
        contentId: "c1",
        action: "hide",
        title: "Rust compiler tips",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      makeFeedback({
        id: "f2",
        contentId: "c1",
        action: "restore",
        title: "Rust compiler tips",
        createdAt: "2026-01-01T00:05:00.000Z",
      }),
      makeFeedback({
        id: "f3",
        contentId: "c2",
        action: "hide",
        title: "Rust compiler news",
        createdAt: "2026-01-01T00:10:00.000Z",
      }),
    ];

    const suggestions = generateRankedSuggestions({ feedback, rules: [] });
    expect(suggestions).toEqual([]);
  });

  it("suppresses candidates already covered by active rules or user interests", () => {
    const feedback: FeedbackEvent[] = [
      makeFeedback({ id: "f1", contentId: "c1", title: "Machine learning clickbait" }),
      makeFeedback({ id: "f2", contentId: "c2", title: "Machine learning clickbait alert" }),
    ];

    const activeRules: FilterRule[] = [
      {
        id: "r1",
        type: "blocked_keyword",
        value: "clickbait",
        platforms: ["reddit"],
        enabled: true,
        origin: "manual",
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const suggestions = generateRankedSuggestions({
      feedback,
      rules: activeRules,
      interests: ["machine learning"],
    });

    expect(suggestions.some((s) => s.value === "clickbait")).toBe(false);
    expect(suggestions.some((s) => s.value.includes("machine learning"))).toBe(false);
  });

  it("supports editing on approval, prevents duplicate rules, handles rejection, and reverses approvals", () => {
    const feedback: FeedbackEvent[] = [
      makeFeedback({ id: "f1", contentId: "c1", title: "Crypto giveaway spam" }),
      makeFeedback({ id: "f2", contentId: "c2", title: "Massive crypto giveaway now" }),
    ];

    const suggestions = generateRankedSuggestions({ feedback, rules: [] });
    const phraseSug = suggestions.find((s) => s.value === "crypto giveaway")!;
    expect(phraseSug).toBeDefined();

    // Rejecting suppresses regeneration without sufficient new evidence
    const rejected = rejectSuggestion(phraseSug, NOW);
    expect(rejected.status).toBe("rejected");

    const regeneratedWithoutNewEvidence = generateRankedSuggestions({
      feedback,
      rules: [],
      existingSuggestions: [rejected],
    });
    expect(regeneratedWithoutNewEvidence.some((s) => s.value === "crypto giveaway")).toBe(false);

    // Adding enough new distinct posts allows resurfacing
    const expandedFeedback = [
      ...feedback,
      makeFeedback({ id: "f3", contentId: "c3", title: "Another crypto giveaway link" }),
      makeFeedback({ id: "f4", contentId: "c4", title: "Free crypto giveaway today" }),
    ];
    const resurfaced = generateRankedSuggestions({
      feedback: expandedFeedback,
      rules: [],
      existingSuggestions: [rejected],
    });
    expect(resurfaced.some((s) => s.value === "crypto giveaway")).toBe(true);

    // Approve with user edits (broaden platform scope)
    const { suggestion: approved, rule } = approveSuggestion(
      phraseSug,
      [],
      { platforms: ["reddit", "youtube"] },
      NOW,
    );
    expect(approved.status).toBe("approved");
    expect(rule.origin).toBe("suggested");
    expect(rule.platforms).toEqual(["reddit", "youtube"]);

    // Duplicate approval against active rules is rejected
    expect(() =>
      approveSuggestion(phraseSug, [rule], { platforms: ["reddit", "youtube"] }, NOW),
    ).toThrow();

    // Reversing an approval identifies the rule to remove
    const { suggestion: reverted, removedRuleId } = revertApprovedSuggestion(approved, [rule], NOW);
    expect(reverted.status).toBe("rejected");
    expect(removedRuleId).toBe(rule.id);
  });

  it("filters Malay/English stopwords, UI chrome (translate), and ubiquitous feed terms via contrastive lift", () => {
    const feedback: FeedbackEvent[] = [
      makeFeedback({
        id: "f1",
        contentId: "c1",
        platform: "threads",
        title: "tak nak tengok drama politik lagi translate",
        description: "zzzzcommonword forex scammer",
      }),
      makeFeedback({
        id: "f2",
        contentId: "c2",
        platform: "threads",
        title: "memang tak nak baca forex scammer translate",
        description: "zzzzcommonword semua orang dah tahu",
      }),
    ];

    // Simulate 20 normal feed posts where "zzzzcommonword" appears in 16 of them (80% background rate)
    // while "forex scammer" only appears in 1 normal post (5% background rate).
    const suggestions = generateRankedSuggestions({
      feedback,
      rules: [],
      backgroundStats: {
        totalDocuments: 20,
        patternDocCounts: {
          "blocked_keyword::zzzzcommonword": 16,
          "blocked_phrase::forex scammer": 1,
          "blocked_keyword::forex": 1,
          "blocked_keyword::scammer": 1,
        },
      },
    });

    const values = suggestions.map((s) => s.value);
    expect(values).not.toContain("tak");
    expect(values).not.toContain("nak");
    expect(values).not.toContain("translate");
    expect(values).not.toContain("zzzzcommonword");
    expect(values).toContain("forex scammer");
  });
});
