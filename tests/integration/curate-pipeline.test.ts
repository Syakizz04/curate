// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CURATE_ATTR_HIDDEN,
  RedditAdapter,
  ThreadsAdapter,
  YouTubeAdapter,
} from "@curate/adapters";
import { HybridFilteringEngine, type ContentClassifier } from "@curate/ai";
import { createFilteringEngine } from "@curate/core";
import type {
  ContentItem,
  FilterDecision,
  FilterRule,
  RuleSuggestion,
  SyncPayloadV1,
} from "@curate/domain";
import { IndexedDbStorage } from "@curate/storage";
import { decryptSyncPayload, encryptSyncPayload } from "@curate/sync";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { BackgroundController } from "../../apps/browser/src/background/controller.js";
import { FeedController } from "../../apps/browser/src/content/feed-controller.js";

const NOW = "2026-01-01T00:00:00.000Z";

function loadFixture(name: string): string {
  return readFileSync(resolve(process.cwd(), "tests/fixtures/dom", name), "utf8");
}

function setUrl(url: string): void {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new URL(url),
  });
}

describe("Curate end-to-end integration pipeline", () => {
  it("persists rules across simulated browser restarts and filters Reddit, YouTube, and Threads with the same shared engine", async () => {
    const idbFactory = new IDBFactory();
    const dbName = `curate_int_${Math.random().toString(36).slice(2)}`;

    // Session 1: User creates rules via dashboard messaging
    const storage1 = new IndexedDbStorage({ dbName, indexedDbFactory: idbFactory });
    const bg1 = new BackgroundController({ storage: storage1, now: () => NOW });

    const rules: FilterRule[] = [
      {
        id: "r-gossip",
        type: "blocked_phrase",
        value: "celebrity gossip",
        platforms: ["reddit", "youtube", "threads"],
        enabled: true,
        origin: "manual",
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: "r-crypto",
        type: "blocked_phrase",
        value: "crypto giveaway",
        platforms: ["reddit"],
        enabled: true,
        origin: "manual",
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    for (const rule of rules) {
      const res = await bg1.handleExternalMessage(
        { type: "UPSERT_RULE", payload: rule },
        "http://localhost:5173",
      );
      expect(res.ok).toBe(true);
    }
    await storage1.close();

    // Session 2: Simulated browser restart reopens IndexedDB and runs adapters across all 3 platforms
    const storage2 = new IndexedDbStorage({ dbName, indexedDbFactory: idbFactory });
    const bg2 = new BackgroundController({ storage: storage2, now: () => NOW });

    const evaluateViaBg = async (item: ContentItem): Promise<FilterDecision> => {
      const res = await bg2.handleMessage({ type: "EVALUATE_CONTENT", payload: { item } });
      if (!res.ok) throw new Error(res.error.message);
      return res.data as FilterDecision;
    };

    const recordFeedbackViaBg = async (event: Parameters<typeof bg2.handleMessage>[0]) => {
      await bg2.handleMessage(event);
    };

    // 1. Reddit
    setUrl("https://www.reddit.com/");
    document.body.innerHTML = loadFixture("reddit.html");
    const redditCtrl = new FeedController({
      adapter: new RedditAdapter(),
      evaluate: evaluateViaBg,
      recordFeedback: (ev) => recordFeedbackViaBg({ type: "RECORD_FEEDBACK", payload: ev }),
      now: () => NOW,
    });
    redditCtrl.start();
    await new Promise((r) => setTimeout(r, 20));

    expect(document.getElementById("t3_ml001")?.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    expect(document.getElementById("t3_cg002")?.getAttribute(CURATE_ATTR_HIDDEN)).toBe("true");
    expect(document.getElementById("t3_legacy03")?.getAttribute(CURATE_ATTR_HIDDEN)).toBe("true");

    // Inspect hidden reasons & manually restore one item
    const redditStatus = redditCtrl.getStatus();
    expect(redditStatus.hiddenItems).toHaveLength(2);
    expect(redditStatus.hiddenItems[0]?.reason).toContain("Hidden by");

    await redditCtrl.restoreItem("t3_cg002");
    expect(document.getElementById("t3_cg002")?.getAttribute(CURATE_ATTR_HIDDEN)).toBeNull();
    redditCtrl.stop();

    // 2. YouTube
    setUrl("https://www.youtube.com/");
    document.body.innerHTML = loadFixture("youtube.html");
    const ytCtrl = new FeedController({
      adapter: new YouTubeAdapter(),
      evaluate: evaluateViaBg,
      recordFeedback: (ev) => recordFeedbackViaBg({ type: "RECORD_FEEDBACK", payload: ev }),
      now: () => NOW,
    });
    ytCtrl.start();
    await new Promise((r) => setTimeout(r, 20));
    expect(ytCtrl.getStatus().hiddenItems).toHaveLength(1);
    expect(ytCtrl.getStatus().hiddenItems[0]?.title).toContain("Celebrity Gossip");
    ytCtrl.stop();

    // 3. Threads
    setUrl("https://www.threads.net/");
    document.body.innerHTML = loadFixture("threads.html");
    const threadsCtrl = new FeedController({
      adapter: new ThreadsAdapter(),
      evaluate: evaluateViaBg,
      recordFeedback: (ev) => recordFeedbackViaBg({ type: "RECORD_FEEDBACK", payload: ev }),
      now: () => NOW,
    });
    threadsCtrl.start();
    await new Promise((r) => setTimeout(r, 20));
    expect(threadsCtrl.getStatus().hiddenItems).toHaveLength(1);
    threadsCtrl.stop();

    await storage2.close();
  });

  it("runs complete assisted feedback-learning lifecycle without silently modifying rules, plus encrypted sync", async () => {
    const idbFactory = new IDBFactory();
    const storage = new IndexedDbStorage({
      dbName: `curate_learn_${Math.random().toString(36).slice(2)}`,
      indexedDbFactory: idbFactory,
    });
    const bg = new BackgroundController({ storage, now: () => NOW });

    // Record repeated unwanted feedback
    await bg.handleMessage({
      type: "RECORD_FEEDBACK",
      payload: {
        id: "fb-1",
        contentId: "yt:spam1",
        platform: "youtube",
        action: "hide",
        title: "Dropshipping hustle course get rich fast",
        source: "Hustle Bros",
        createdAt: NOW,
      },
    });
    await bg.handleMessage({
      type: "RECORD_FEEDBACK",
      payload: {
        id: "fb-2",
        contentId: "yt:spam2",
        platform: "youtube",
        action: "dismiss",
        title: "Dropshipping hustle secrets exposed",
        source: "Hustle Bros",
        createdAt: NOW,
      },
    });

    // Generate suggestions -> active rules must still be empty!
    const sugResp = await bg.handleMessage({ type: "GENERATE_SUGGESTIONS" });
    expect(sugResp.ok).toBe(true);
    expect(await storage.rules.list()).toHaveLength(0);

    const suggestions = (sugResp.ok ? sugResp.data : []) as RuleSuggestion[];
    const phraseSuggestion = suggestions.find(
      (s) => s.type === "blocked_phrase" && s.value === "dropshipping hustle",
    );
    expect(phraseSuggestion).toBeDefined();

    // Before approval, matching content is STILL shown
    const beforeApproval = await bg.handleMessage({
      type: "EVALUATE_CONTENT",
      payload: {
        item: {
          id: "yt:test",
          platform: "youtube",
          title: "My dropshipping hustle blueprint",
          url: "https://youtube.com/watch?v=test",
        },
      },
    });
    expect(beforeApproval.ok && (beforeApproval.data as FilterDecision).action).toBe("show");

    // User approves suggestion -> rule becomes active
    const approveResp = await bg.handleMessage({
      type: "APPROVE_SUGGESTION",
      payload: { id: phraseSuggestion!.id },
    });
    expect(approveResp.ok).toBe(true);

    const afterApproval = await bg.handleMessage({
      type: "EVALUATE_CONTENT",
      payload: {
        item: {
          id: "yt:test",
          platform: "youtube",
          title: "My dropshipping hustle blueprint",
          url: "https://youtube.com/watch?v=test",
        },
      },
    });
    expect(afterApproval.ok && (afterApproval.data as FilterDecision).action).toBe("hide");

    // Encrypted sync round-trip
    const exportResp = await bg.handleMessage({ type: "EXPORT_DATA" });
    expect(exportResp.ok).toBe(true);
    const payload = (exportResp.ok ? exportResp.data : null) as SyncPayloadV1;
    const encrypted = await encryptSyncPayload(payload, "my-secret-sync-pass", 10_000);
    const decrypted = await decryptSyncPayload(encrypted, "my-secret-sync-pass");
    expect(decrypted.rules).toHaveLength(1);

    // Reverse approval -> rule is removed and content shows again
    const revertResp = await bg.handleMessage({
      type: "REVERT_SUGGESTION",
      payload: { id: phraseSuggestion!.id },
    });
    expect(revertResp.ok).toBe(true);
    const afterRevert = await bg.handleMessage({
      type: "EVALUATE_CONTENT",
      payload: {
        item: {
          id: "yt:test",
          platform: "youtube",
          title: "My dropshipping hustle blueprint",
          url: "https://youtube.com/watch?v=test",
        },
      },
    });
    expect(afterRevert.ok && (afterRevert.data as FilterDecision).action).toBe("show");

    await storage.close();
  });

  it("handles offline operation, AI failure fallback, and high-throughput feed evaluation cleanly", async () => {
    const failingClassifier: ContentClassifier = {
      modelId: "offline-missing-model",
      initialize: async () => {
        throw new Error("Offline: local model weights not found");
      },
      classify: async () => {
        throw new Error("Offline: local model weights not found");
      },
      dispose: async () => {},
    };

    const ruleEngine = createFilteringEngine();
    const hybrid = new HybridFilteringEngine({ ruleEngine, classifier: failingClassifier });

    const rules: FilterRule[] = Array.from({ length: 50 }, (_, idx) => ({
      id: `r-${idx}`,
      type: idx % 2 === 0 ? "blocked_keyword" : "blocked_phrase",
      value: idx === 0 ? "celebrity gossip" : `unwanted topic ${idx}`,
      platforms: ["reddit", "youtube", "threads"],
      enabled: true,
      origin: "manual",
      createdAt: NOW,
      updatedAt: NOW,
    }));

    const start = performance.now();
    for (let i = 0; i < 500; i++) {
      const decision = ruleEngine.evaluate(
        {
          id: `perf-${i}`,
          platform: "reddit",
          title: i % 10 === 0 ? "Breaking celebrity gossip post" : `Engineering post number ${i}`,
          url: `https://reddit.com/p/${i}`,
        },
        rules,
      );
      expect(decision.action).toBe(i % 10 === 0 ? "hide" : "show");
    }
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(1000);

    // Hybrid fallback survives classifier failure gracefully
    const fallbackDecision = await hybrid.evaluate(
      {
        id: "safe-1",
        platform: "reddit",
        title: "Clean systems design notes",
        url: "https://reddit.com/safe-1",
      },
      rules,
      { interests: [], updatedAt: NOW },
      true,
    );
    expect(fallbackDecision.action).toBe("show");
    expect(fallbackDecision.reason).toContain("fallback");
  });
});
