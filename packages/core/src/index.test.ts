import type { ContentItem, FilterRule } from "@curate/domain";
import { describe, expect, it } from "vitest";
import {
  createFilteringEngine,
  normalizeRule,
  normalizeSource,
  normalizeText,
  tokenizeText,
} from "./index.js";

const NOW = "2026-01-01T00:00:00.000Z";

function makeRule(
  overrides: Partial<FilterRule> & Pick<FilterRule, "id" | "type" | "value">,
): FilterRule {
  return {
    platforms: ["reddit", "youtube", "threads"],
    enabled: true,
    origin: "manual",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeItem(overrides: Partial<ContentItem> = {}): ContentItem {
  return {
    id: "item-1",
    platform: "reddit",
    title: "Default title",
    url: "https://www.reddit.com/r/programming/comments/abc/default",
    ...overrides,
  };
}

describe("@curate/core normalisation", () => {
  it("normalises casing, whitespace, diacritics, and Unicode compatibility forms", () => {
    expect(normalizeText("  Café   CRÈME \t\n Ｆｕｌｌｗｉｄｔｈ ")).toBe("cafe creme fullwidth");
    expect(tokenizeText("Hello, #World! Machine-Learning's future.")).toEqual([
      "hello",
      "world",
      "machine",
      "learning",
      "future",
    ]);
    expect(tokenizeText("C++ vs C# and C in 100 Seconds; don't miss it")).toEqual([
      "c++",
      "vs",
      "c#",
      "and",
      "c",
      "in",
      "100",
      "seconds",
      "dont",
      "miss",
      "it",
    ]);
  });

  it("normalises source names and rules deterministically", () => {
    expect(normalizeSource("  /r/CryptoCurrency ")).toBe("r/cryptocurrency");
    const rule = normalizeRule(
      makeRule({
        id: "r1",
        type: "blocked_phrase",
        value: "  Celebrity   GOSSIP ",
        platforms: ["reddit", "reddit", "youtube"],
      }),
    );
    expect(rule.value).toBe("celebrity gossip");
    expect(rule.platforms).toEqual(["reddit", "youtube"]);
  });
});

describe("@curate/core RuleBasedFilteringEngine", () => {
  const engine = createFilteringEngine();

  it("matches whole keywords without accidental substring matches", () => {
    const rules = [makeRule({ id: "k1", type: "blocked_keyword", value: "cat" })];

    const falsePositiveCandidate = makeItem({
      id: "fp-1",
      title: "New category system for scattered catalogs",
    });
    expect(engine.evaluate(falsePositiveCandidate, rules).action).toBe("show");

    const truePositive = makeItem({
      id: "tp-1",
      title: "Look at my cat! #cute",
    });
    const decision = engine.evaluate(truePositive, rules);
    expect(decision.action).toBe("hide");
    expect(decision.matchedRules).toEqual(["k1"]);
    expect(decision.reason).toContain('blocked_keyword "cat"');
  });

  it("matches multiword phrases across punctuation and whitespace variations", () => {
    const rules = [makeRule({ id: "p1", type: "blocked_phrase", value: "celebrity gossip" })];

    const matched = makeItem({
      title: "Breaking: Celebrity   Gossip!! Weekly roundup",
    });
    expect(engine.evaluate(matched, rules).action).toBe("hide");

    const nonContiguous = makeItem({
      title: "Celebrity discusses local gossip magazine",
    });
    expect(engine.evaluate(nonContiguous, rules).action).toBe("show");
  });

  it("matches keywords and phrases in descriptions as well as titles", () => {
    const rules = [makeRule({ id: "p1", type: "blocked_phrase", value: "crypto giveaway" })];
    const item = makeItem({
      title: "Live stream right now",
      description: "Join our huge CRYPTO GIVEAWAY in the link below",
    });

    const decision = engine.evaluate(item, rules);
    expect(decision.action).toBe("hide");
    expect(decision.matchedRuleDetails?.[0]?.field).toBe("description");
  });

  it("handles Unicode diacritics and CJK scripts", () => {
    const rules = [
      makeRule({ id: "u1", type: "blocked_keyword", value: "resume" }),
      makeRule({ id: "u2", type: "blocked_keyword", value: "仮想通貨" }),
    ];

    expect(engine.evaluate(makeItem({ title: "Fix your Résumé today" }), rules).action).toBe(
      "hide",
    );
    expect(engine.evaluate(makeItem({ title: "最新の仮想通貨ニュース" }), rules).action).toBe(
      "hide",
    );
  });

  it("matches sources across subreddits, YouTube channels, and Threads handles", () => {
    const rules = [
      makeRule({
        id: "s1",
        type: "blocked_source",
        value: "r/CryptoMoonShots",
        platforms: ["reddit"],
      }),
      makeRule({
        id: "s2",
        type: "blocked_source",
        value: "Clickbait Daily",
        platforms: ["youtube"],
      }),
      makeRule({
        id: "s3",
        type: "blocked_source",
        value: "@drama_alerts",
        platforms: ["threads"],
      }),
    ];

    expect(
      engine.evaluate(
        makeItem({ platform: "reddit", source: "CryptoMoonShots", title: "To the moon" }),
        rules,
      ).action,
    ).toBe("hide");

    expect(
      engine.evaluate(
        makeItem({
          platform: "youtube",
          source: "  clickbait daily ",
          title: "You won't believe this",
        }),
        rules,
      ).action,
    ).toBe("hide");

    expect(
      engine.evaluate(
        makeItem({ platform: "threads", author: "drama_alerts", title: "Hot take" }),
        rules,
      ).action,
    ).toBe("hide");
  });

  it("matches blocked_category rules", () => {
    const rules = [makeRule({ id: "c1", type: "blocked_category", value: "sponsored" })];
    expect(
      engine.evaluate(makeItem({ title: "Cool product", category: "Sponsored" }), rules).action,
    ).toBe("hide");
  });

  it("enforces platform-specific scopes and skips disabled rules", () => {
    const rules = [
      makeRule({
        id: "r-reddit",
        type: "blocked_phrase",
        value: "crypto giveaway",
        platforms: ["reddit"],
      }),
      makeRule({
        id: "r-disabled",
        type: "blocked_keyword",
        value: "giveaway",
        enabled: false,
      }),
    ];

    const youtubeItem = makeItem({ platform: "youtube", title: "Huge crypto giveaway" });
    expect(engine.evaluate(youtubeItem, rules).action).toBe("show");

    const redditItem = makeItem({ platform: "reddit", title: "Huge crypto giveaway" });
    expect(engine.evaluate(redditItem, rules).action).toBe("hide");
  });

  it("enforces precedence: allow rules override standard block rules", () => {
    const rules = [
      makeRule({ id: "b1", type: "blocked_keyword", value: "crypto" }),
      makeRule({ id: "a1", type: "allowed_keyword", value: "machine learning" }),
    ];

    const item = makeItem({
      title: "Applying machine learning to detect crypto fraud",
    });

    const decision = engine.evaluate(item, rules);
    expect(decision.action).toBe("show");
    expect(decision.matchedRules).toEqual(["a1", "b1"]);
    expect(decision.reason).toContain("Shown by allow rule(s)");
    expect(decision.reason).toContain("overrode blocking rule(s)");
  });

  it("enforces precedence: hard blocks always override allow rules", () => {
    const rules = [
      makeRule({ id: "hb-source", type: "blocked_source", value: "r/spam_central" }),
      makeRule({ id: "a1", type: "allowed_keyword", value: "machine learning" }),
      makeRule({
        id: "hb-kw",
        type: "blocked_keyword",
        value: "scam",
        priority: "hard",
      }),
    ];

    const sourceBlocked = makeItem({
      source: "r/spam_central",
      title: "Machine learning tutorial",
    });
    const d1 = engine.evaluate(sourceBlocked, rules);
    expect(d1.action).toBe("hide");
    expect(d1.matchedRules).toEqual(["hb-source", "a1"]);
    expect(d1.reason).toContain("hard-block");
    expect(d1.reason).toContain("overrode allow rule(s)");

    const hardKwBlocked = makeItem({
      source: "r/ml",
      title: "Machine learning scam exposed",
    });
    const d2 = engine.evaluate(hardKwBlocked, rules);
    expect(d2.action).toBe("hide");
    expect(d2.matchedRules).toEqual(["hb-kw", "a1"]);
  });

  it("shows content when no rules match and supports batch evaluation", () => {
    const rules = [makeRule({ id: "b1", type: "blocked_keyword", value: "gossip" })];
    const items = [
      makeItem({ id: "1", title: "TypeScript 5.9 release notes" }),
      makeItem({ id: "2", title: "Daily gossip column" }),
    ];

    const decisions = engine.evaluateBatch(items, rules);
    expect(decisions.map((d) => [d.contentId, d.action])).toEqual([
      ["1", "show"],
      ["2", "hide"],
    ]);
    expect(decisions[0]?.reason).toBe("Shown because no blocking rules matched.");
  });
});
