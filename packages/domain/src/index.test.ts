import { describe, expect, it } from "vitest";
import {
  ALL_PLATFORMS,
  createDefaultInterestProfile,
  createDefaultSettings,
  isAllowRuleType,
  isBlockingRuleType,
  isFeedbackAction,
  isNegativeFeedbackAction,
  isPlatform,
  isRuleType,
} from "./index.js";

describe("@curate/domain guards and defaults", () => {
  it("validates supported platforms", () => {
    for (const platform of ALL_PLATFORMS) {
      expect(isPlatform(platform)).toBe(true);
    }
    expect(isPlatform("tiktok")).toBe(false);
    expect(isPlatform(null)).toBe(false);
  });

  it("classifies rule types accurately", () => {
    expect(isRuleType("blocked_keyword")).toBe(true);
    expect(isRuleType("unknown_rule")).toBe(false);

    expect(isBlockingRuleType("blocked_keyword")).toBe(true);
    expect(isBlockingRuleType("blocked_phrase")).toBe(true);
    expect(isBlockingRuleType("blocked_source")).toBe(true);
    expect(isBlockingRuleType("blocked_category")).toBe(true);
    expect(isBlockingRuleType("allowed_keyword")).toBe(false);

    expect(isAllowRuleType("allowed_keyword")).toBe(true);
    expect(isAllowRuleType("allowed_source")).toBe(true);
    expect(isAllowRuleType("blocked_source")).toBe(false);
  });

  it("validates feedback actions", () => {
    expect(isFeedbackAction("hide")).toBe(true);
    expect(isFeedbackAction("not_interested")).toBe(true);
    expect(isFeedbackAction("spam")).toBe(false);

    expect(isNegativeFeedbackAction("hide")).toBe(true);
    expect(isNegativeFeedbackAction("dismiss")).toBe(true);
    expect(isNegativeFeedbackAction("report")).toBe(true);
    expect(isNegativeFeedbackAction("not_interested")).toBe(true);
    expect(isNegativeFeedbackAction("restore")).toBe(false);
    expect(isNegativeFeedbackAction("approve")).toBe(false);
  });

  it("creates local-first default settings with experimental AI disabled", () => {
    const settings = createDefaultSettings("2026-01-01T00:00:00.000Z");
    expect(settings.enabled).toBe(true);
    expect(settings.ai.experimentalEnabled).toBe(false);
    expect(settings.platforms.reddit.enabled).toBe(true);
    expect(settings.platforms.youtube.enabled).toBe(true);
    expect(settings.platforms.threads.enabled).toBe(true);

    const profile = createDefaultInterestProfile("2026-01-01T00:00:00.000Z");
    expect(profile.interests).toEqual([]);
  });
});
